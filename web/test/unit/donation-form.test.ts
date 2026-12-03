import fc from 'fast-check';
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

function fixture() {
  const api = new FakeDonationApi();
  const cards = new FakeCardFields();
  const identity = new MemoryIdentity();
  const scheduler = new ManualScheduler();
  let sequence = 0;
  const form = new DonationFormModel(
    api,
    cards,
    identity,
    scheduler,
    () => `id-${++sequence}`,
    () => {},
  );
  return { api, cards, identity, scheduler, form };
}

test.each(['0.49', '100.01', '1.001', '-1', '1e2', '', 'NaN'])(
  'invalid USD input %s never allocates a donation or token',
  async (amount) => {
    const { form, api, cards, identity } = fixture();
    await form.start();
    form.setAmount(amount);
    await form.submit();
    expect(form.state.messageKind).toBe('alert');
    expect(identity.read()).toBeNull();
    expect(api.submissions).toEqual([]);
    expect(cards.tokens).toBe(0);
  },
);

test('supported amounts preserve exact cents and submitted amounts cannot change', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 50, max: 10_000 }),
      fc.array(fc.string(), { maxLength: 10 }),
      async (cents, edits) => {
        const { form, api, identity } = fixture();
        const outcome = new Deferred<DonationResponseDto>();
        api.submitResult = () => outcome.promise;
        await form.start();
        const amount = `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
        form.setAmount(amount);
        const submitted = form.submit();
        await settle();
        for (const edit of edits) form.setAmount(edit);
        await form.submit();
        expect(form.state.amount).toBe(amount);
        expect(api.submissions).toEqual([
          {
            donationId: 'id-1',
            amountCents: cents,
            confirmationTokenId: 'ctoken_test',
          },
        ]);
        expect(identity.read()).toBe('id-1');
        outcome.resolve({ donationId: 'id-1', status: 'succeeded' });
        await submitted;
        expect(identity.read()).toBeNull();
        form.dispose();
      },
    ),
    { numRuns: 100 },
  );
});

test.each(['succeeded', 'declined'] as const)(
  '%s resets fields and identity but retains the accessible outcome while editing',
  async (status) => {
    const { form, api, cards, identity } = fixture();
    api.submitResult = async (value) => ({
      donationId: value.donationId,
      status,
    });
    await form.start();
    form.setAmount('1');
    await form.submit();
    expect(form.state.busy).toBe(false);
    expect(form.state.amount).toBe('');
    expect(identity.read()).toBeNull();
    expect(cards.resets).toBe(1);
    const message = form.state.message;
    form.setAmount('2');
    expect(form.state.message).toBe(message);
    api.submitResult = async (value) => ({
      donationId: value.donationId,
      status: 'pending',
    });
    await form.submit();
    expect(api.submissions.map(({ donationId }) => donationId)).toEqual([
      'id-1',
      'id-2',
    ]);
    expect(form.state.message).toBe('Processing your donation…');
    expect(form.state.messageKind).toBe('status');
  },
);

test('hosted validation errors before submission allow correcting the current form', async () => {
  const { form, api, cards, identity } = fixture();
  cards.invalid = true;
  await form.start();
  form.setAmount('1');
  await form.submit();
  expect(form.state.busy).toBe(false);
  expect(form.state.amount).toBe('1');
  expect(identity.read()).toBeNull();
  expect(api.submissions).toEqual([]);
});

test('authentication is reconciled by a scheduled authoritative status lookup', async () => {
  const { form, api, cards, scheduler } = fixture();
  api.submitResult = async (value) => ({
    donationId: value.donationId,
    status: 'requires_action',
    nextAction: { clientSecret: 'action' },
  });
  api.statusResult = async (id) => ({ donationId: id, status: 'succeeded' });
  await form.start();
  form.setAmount('1');
  await form.submit();
  await settle();
  expect(cards.authentications).toBe(1);
  scheduler.next();
  await settle();
  expect(api.lookups).toEqual(['id-1']);
  expect(form.state.message).toContain('succeeded');
});

test.each(['succeeded', 'declined'] as const)(
  '%s stays final when replacement card fields fail to load',
  async (status) => {
    const { form, api, cards, identity, scheduler } = fixture();
    api.submitResult = async (value) => ({
      donationId: value.donationId,
      status,
    });
    await form.start();
    cards.unavailable = true;
    form.setAmount('1');
    await form.submit();
    expect(identity.read()).toBeNull();
    expect(form.state.amount).toBe('');
    expect(form.state.ready).toBe(false);
    expect(form.state.busy).toBe(true);
    expect(form.state.message).toContain(
      status === 'succeeded'
        ? 'Your donation succeeded'
        : 'Your card was declined',
    );
    expect(form.state.message).toContain('Reload to try again');
    await form.submit();
    expect(api.submissions).toHaveLength(1);
    expect(scheduler.tasks.filter((task) => !task.cancelled)).toHaveLength(0);
    form.dispose();
    cards.unavailable = false;
    const reloaded = new DonationFormModel(
      api,
      cards,
      identity,
      scheduler,
      () => 'next-id',
      () => {},
    );
    await reloaded.start();
    expect(reloaded.state.ready).toBe(true);
    expect(reloaded.state.busy).toBe(false);
    expect(api.submissions).toHaveLength(1);
    reloaded.dispose();
  },
);
