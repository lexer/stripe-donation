import { randomUUID } from 'node:crypto';
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { Donation } from '../../src/donations/domain/donation';
import type { PaymentSnapshot } from '../../src/donations/domain/payment-gateway';
import { UsdAmount } from '../../src/donations/domain/usd-amount';

function reserved(): Donation {
  return Donation.submitted({
    donationId: randomUUID(),
    amountCents: 100,
    confirmationTokenId: 'ctoken_test',
  });
}

function payment(
  donation: Donation,
  state: PaymentSnapshot['state'],
): PaymentSnapshot {
  return {
    id: 'pi_test',
    donationId: donation.id,
    amountCents: 100,
    state,
  };
}

describe('USD amounts', () => {
  test.each(['0.50', '1', '1.01', '100'])('accepts exact cents: %s', (text) => {
    expect(UsdAmount.parse(text).cents).toBe(Math.round(Number(text) * 100));
  });

  test.each([
    '0',
    '0.49',
    '-1',
    '1.001',
    '1e2',
    'NaN',
    'Infinity',
    '100.01',
    '',
    '.50',
  ])('rejects invalid amount: %s', (text) => {
    expect(() => UsdAmount.parse(text)).toThrow();
  });

  test.each([NaN, Infinity, 50.5, Number.MAX_SAFE_INTEGER])(
    'rejects invalid cents: %s',
    (cents) => {
      expect(() => new UsdAmount(cents)).toThrow();
    },
  );

  test('decimal parsing preserves all supported integer cents', () => {
    fc.assert(
      fc.property(fc.integer({ min: 50, max: 10_000 }), (cents) => {
        const dollars = `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
        expect(UsdAmount.parse(dollars).cents).toBe(cents);
      }),
      { numRuns: 200 },
    );
  });
});

test('submitted parameters are immutable across replay and provider transitions', () => {
  const donation = reserved();
  const original = {
    donationId: donation.id,
    amountCents: 100,
    confirmationTokenId: 'ctoken_test',
  };
  expect(donation.accepts(Donation.submitted(original))).toBe(true);
  expect(
    donation.accepts(Donation.submitted({ ...original, amountCents: 101 })),
  ).toBe(false);
  expect(
    donation.accepts(
      Donation.submitted({
        ...original,
        confirmationTokenId: 'ctoken_changed',
      }),
    ),
  ).toBe(false);
  expect(
    donation.checkpoint(payment(donation, 'unconfirmed')).amount?.cents,
  ).toBe(100);
});

test.each(['succeeded', 'declined'] as const)(
  '%s is absorbing for every later outcome sequence',
  (terminal) => {
    fc.assert(
      fc.property(
        fc.array(
          fc.constantFrom<PaymentSnapshot['state']>(
            'unconfirmed',
            'processing',
            'requires_action',
            'succeeded',
            'declined',
            'unknown',
          ),
          { maxLength: 30 },
        ),
        (states) => {
          const initial = reserved();
          let donation = initial.resolve(payment(initial, terminal));
          for (const state of states)
            donation = donation.resolve(payment(donation, state));
          expect(donation.status).toBe(terminal);
        },
      ),
      { numRuns: 100 },
    );
  },
);

test('unconfirmed payment is pending rather than declined', () => {
  const donation = reserved();
  expect(donation.resolve(payment(donation, 'unconfirmed')).status).toBe(
    'pending',
  );
});

test('rejects mismatched payment identity and amount', () => {
  const donation = reserved();
  for (const change of [
    { donationId: randomUUID() },
    { amountCents: 101 },
    { id: 'wrong' },
  ]) {
    expect(() =>
      donation.resolve({ ...payment(donation, 'succeeded'), ...change }),
    ).toThrow();
  }
  const saved = donation.checkpoint(payment(donation, 'unconfirmed'));
  expect(() =>
    saved.resolve({ ...payment(donation, 'succeeded'), id: 'pi_other' }),
  ).toThrow();
});

test('domain factories reject invalid identities and tokens', () => {
  expect(() =>
    Donation.submitted({
      donationId: 'invalid',
      amountCents: 100,
      confirmationTokenId: 'ctoken_test',
    }),
  ).toThrow('ID');
  expect(() =>
    Donation.submitted({
      donationId: randomUUID(),
      amountCents: 100,
      confirmationTokenId: 'pm_test',
    }),
  ).toThrow('parameters');
});

test.each([
  null,
  undefined,
  'invalid',
  100,
  [],
  {},
  { donationId: 123, amountCents: 100, confirmationTokenId: 'ctoken_test' },
  {
    donationId: randomUUID(),
    amountCents: '100',
    confirmationTokenId: 'ctoken_test',
  },
  { donationId: randomUUID(), amountCents: 100, confirmationTokenId: null },
])('rejects malformed untrusted submission: %j', (input) => {
  expect(() => Reflect.apply(Donation.submitted, Donation, [input])).toThrow(
    'Invalid donation submission.',
  );
});

test('domain constructors reject incomplete and inconsistent payment states', () => {
  const id = randomUUID();
  expect(
    () => new Donation(id, null, 'ctoken_test', null, 'retired_missing'),
  ).toThrow('only its identity');
  expect(
    () =>
      new Donation(id, new UsdAmount(100), 'ctoken_test', null, 'succeeded'),
  ).toThrow('payment reference');
  expect(
    () =>
      new Donation(id, new UsdAmount(100), 'ctoken_test', null, 'processing'),
  ).toThrow('payment reference');
  expect(
    () =>
      new Donation(
        id,
        new UsdAmount(100),
        'ctoken_test',
        null,
        'pending',
        'card_declined',
      ),
  ).toThrow('safe payment error');
});

test('a retired identity cannot be turned into a submitted donation', () => {
  const id = randomUUID();
  const retired = Donation.retired(id);
  expect(
    retired.accepts(
      Donation.submitted({
        donationId: id,
        amountCents: 100,
        confirmationTokenId: 'ctoken_test',
      }),
    ),
  ).toBe(false);
  expect(() =>
    retired.acceptUpdate(
      Donation.submitted({
        donationId: id,
        amountCents: 100,
        confirmationTokenId: 'ctoken_test',
      }),
    ),
  ).toThrow('parameters cannot change');
});
