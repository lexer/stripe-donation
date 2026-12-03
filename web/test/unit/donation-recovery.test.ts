import { expect, test } from 'vitest';
import type { DonationResponseDto } from '../../../shared/donations';
import { DonationFormModel } from '../../src/donations/domain/donation-form';
import {
  Deferred,
  FakeCardFields,
  FakeDonationApi,
  ManualScheduler,
  MemoryIdentity,
  settle,
} from './donation-fakes';

function fixture(identity = new MemoryIdentity(), api = new FakeDonationApi()) {
  const cards = new FakeCardFields();
  const scheduler = new ManualScheduler();
  let count = 0;
  const form = new DonationFormModel(
    api,
    cards,
    identity,
    scheduler,
    () => `donation-${++count}`,
    () => {},
  );
  return { identity, api, cards, scheduler, form };
}

test('a fresh ready form no longer displays its initialization loading notice', async () => {
  const { form } = fixture();
  await form.start();
  expect(form.state.ready).toBe(true);
  expect(form.state.busy).toBe(false);
  expect(form.state.message).toBe('');
  form.dispose();
});

test('recovers immediately, then waits 1, 2, 4, 5 and repeated 5 seconds after completed requests', async () => {
  const { identity, api, scheduler, form } = fixture();
  identity.write('stored');
  let requests = 0;
  api.statusResult = async (id) => {
    requests += 1;
    if (requests % 2 === 0) throw new Error('Network unavailable');
    return { donationId: id, status: 'pending' };
  };
  await form.start();
  expect(api.lookups).toEqual(['stored']);
  for (const milliseconds of [1000, 2000, 4000, 5000, 5000, 5000]) {
    expect(scheduler.tasks.at(-1)?.milliseconds).toBe(milliseconds);
    expect(scheduler.tasks.filter((task) => !task.cancelled)).toHaveLength(1);
    scheduler.next();
    await settle();
    expect(form.state.busy).toBe(true);
    expect(identity.read()).toBe('stored');
  }
  form.dispose();
  expect(scheduler.tasks.every((task) => task.cancelled)).toBe(true);
});

test('slow status requests never overlap or start a delay before finishing', async () => {
  const { identity, api, scheduler, form } = fixture();
  const pending = new Deferred<DonationResponseDto>();
  identity.write('stored');
  api.statusResult = () => pending.promise;
  const started = form.start();
  await settle();
  expect(api.lookups).toHaveLength(1);
  expect(scheduler.tasks).toEqual([]);
  identity.external('stored');
  await settle();
  expect(api.lookups).toHaveLength(1);
  pending.resolve({ donationId: 'stored', status: 'pending' });
  await started;
  await settle();
  expect(scheduler.tasks.at(-1)?.milliseconds).toBe(1000);
  expect(scheduler.tasks.filter((task) => !task.cancelled)).toHaveLength(1);
  form.dispose();
});

test.each(['missing', 'declined', 'succeeded'] as const)(
  'authoritative %s clears the matching ID and stops polling',
  async (outcome) => {
    const { identity, api, scheduler, form } = fixture();
    identity.write('stored');
    api.statusResult = async (id) =>
      outcome === 'missing' ? 'missing' : { donationId: id, status: outcome };
    await form.start();
    expect(identity.read()).toBeNull();
    expect(form.state.busy).toBe(false);
    expect(form.state.amount).toBe('');
    expect(scheduler.tasks).toEqual([]);
    expect(form.state.messageKind).toBe(
      outcome === 'declined' ? 'alert' : 'status',
    );
  },
);

test('ID changes cancel the previous schedule and resolve the new ID immediately', async () => {
  const { identity, api, scheduler, form } = fixture();
  identity.write('old');
  await form.start();
  const oldTimer = scheduler.tasks[0];
  identity.external('new');
  await settle();
  expect(oldTimer?.cancelled).toBe(true);
  expect(api.lookups).toEqual(['old', 'new']);
  expect(scheduler.tasks.at(-1)?.milliseconds).toBe(1000);
  oldTimer?.work();
  await settle();
  expect(api.lookups).toEqual(['old', 'new']);
  identity.external(null);
  await settle();
  expect(form.state.busy).toBe(false);
  expect(scheduler.tasks.every((task) => task.cancelled)).toBe(true);
});

test('an old in-flight status result cannot clear a newer ID or reset its state', async () => {
  const { identity, api, cards, form } = fixture();
  const old = new Deferred<DonationResponseDto>();
  identity.write('old');
  api.statusResult = async (id) =>
    id === 'old' ? old.promise : { donationId: id, status: 'pending' };
  const started = form.start();
  await settle();
  identity.external('new');
  await settle();
  old.resolve({ donationId: 'old', status: 'succeeded' });
  await started;
  await settle();
  expect(identity.read()).toBe('new');
  expect(form.state.busy).toBe(true);
  expect(form.state.message).toBe('Checking your donation…');
  expect(cards.resets).toBe(0);
  form.dispose();
});

test('an old submission response cannot clear an externally replaced ID', async () => {
  const { identity, api, cards, form } = fixture();
  const old = new Deferred<DonationResponseDto>();
  api.submitResult = () => old.promise;
  await form.start();
  form.setAmount('1');
  const submitted = form.submit();
  await settle();
  identity.external('new');
  old.resolve({ donationId: 'donation-1', status: 'succeeded' });
  await submitted;
  await settle();
  expect(identity.read()).toBe('new');
  expect(form.state.busy).toBe(true);
  expect(cards.resets).toBe(0);
  expect(api.submissions).toHaveLength(1);
  form.dispose();
});

test('competing tabs do not queue a second charge after the active donation finishes', async () => {
  const first = fixture();
  const second = fixture(first.identity.fork(), first.api);
  const outcome = new Deferred<DonationResponseDto>();
  first.api.submitResult = () => outcome.promise;
  await first.form.start();
  await second.form.start();
  first.form.setAmount('1');
  second.form.setAmount('2');
  const submitted = first.form.submit();
  const competing = second.form.submit();
  await settle();
  expect(first.api.submissions).toHaveLength(1);
  outcome.resolve({ donationId: 'donation-1', status: 'succeeded' });
  await Promise.all([submitted, competing]);
  await settle();
  expect(first.api.submissions).toHaveLength(1);
  expect(first.identity.read()).toBeNull();
  expect(first.form.state.amount).toBe('');
  expect(second.form.state.amount).toBe('');
  expect(first.form.state.busy).toBe(false);
  expect(second.form.state.busy).toBe(false);
  first.form.dispose();
  second.form.dispose();
});

test('polling continues during bank authentication and authenticates a secret once', async () => {
  const { identity, api, scheduler } = fixture();
  const authentication = new Deferred<void>();
  class WaitingCardFields extends FakeCardFields {
    override async authenticate() {
      this.authentications += 1;
      await authentication.promise;
    }
  }
  const cards = new WaitingCardFields();
  const form = new DonationFormModel(
    api,
    cards,
    identity,
    scheduler,
    () => 'new',
    () => {},
  );
  identity.write('stored');
  api.statusResult = async (id) => ({
    donationId: id,
    status: 'requires_action',
    nextAction: { clientSecret: 'action' },
  });
  await form.start();
  await settle();
  expect(cards.authentications).toBe(1);
  scheduler.next();
  await settle();
  expect(api.lookups).toHaveLength(2);
  expect(cards.authentications).toBe(1);
  authentication.resolve();
  await settle();
  form.dispose();
});

test('disposing the page ignores outstanding results and storage hints', async () => {
  const { identity, api, form } = fixture();
  const pending = new Deferred<DonationResponseDto>();
  identity.write('stored');
  api.statusResult = () => pending.promise;
  const started = form.start();
  await settle();
  const state = form.state;
  form.dispose();
  pending.resolve({ donationId: 'stored', status: 'succeeded' });
  await started;
  identity.external('another');
  await settle();
  expect(form.state).toEqual(state);
  expect(api.lookups).toEqual(['stored']);
});
