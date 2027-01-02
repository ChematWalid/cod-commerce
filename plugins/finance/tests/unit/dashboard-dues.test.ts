import {
  compensationAmountBodySchema,
  compensationGivenBackBodySchema,
  compensationKeptBodySchema,
  type CompensationView,
  type DueEntryView,
  duePaymentBodySchema,
  FINANCE_ERROR_CODES as C,
  refundAmountBodySchema,
  type RefundView,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  changeRefundOf,
  correctRefundOf,
  elsewhereWordsOf,
  expectOf,
  giveBackOf,
  keepOf,
  payRefundOf,
  receiveOf,
  standingIdOf,
} from '../../dashboard/model/due-entries';
import type { Entry, EntrySpec } from '../../dashboard/model/entry';
import { FinanceApiError, givenElsewhereWordsOf, refundNowOf } from '../../dashboard/model/errors';

const REFUND: RefundView = {
  ...{ id: '5', storeId: '1', codOrderId: '70', orderNumber: '1070', returnId: '3', dueAt: '2026-12-01T10:00:00.000Z' },
  ...{ heldElsewhere: 0, leftForOrder: null },
  ...{ state: 'owed', proposed: 3_000, ceiling: null, toReview: false, amount: 3_000, paid: 1_000, left: 2_000 },
  entries: [],
};
const ENTRY: Entry = {
  ...{ amount: 500, walletId: '9', toWalletId: '', method: 'cash', currency: 'DZD', name: '' },
  ...{ occurredAt: '2026-12-02T10:00:00.000Z', day: '', category: '', note: 'agreed' },
};
const sent = (spec: EntrySpec, change: Partial<Entry> = {}) => {
  const { path, body } = spec.write({ ...ENTRY, ...change });
  return { path, body: { ...body, idempotencyKey: crypto.randomUUID() } };
};

describe('a refund in the dialogs', () => {
  it('offers what the server says is left', () => {
    const spec = payRefundOf(REFUND);

    expect(spec.fields.amount?.initial).toBe('2000');
    expect(sent(spec).path).toBe('/finance/refunds/5/entries');
    expect(duePaymentBodySchema.safeParse(sent(spec).body).success).toBe(true);
  });

  it('sends the worked-out amount it showed, also after a refusal brought a new one', () => {
    const refund = { ...REFUND, proposed: 2_400 };
    const now = refundNowOf(new FinanceApiError(409, C.REFUND_CHANGED, { refund }));

    expect(sent(changeRefundOf(REFUND)).body).toMatchObject({ kind: 'amount', amount: 500, seen: 3_000 });
    expect(sent(changeRefundOf(now ?? REFUND)).body).toMatchObject({ amount: 500, seen: 2_400 });
    expect(refundAmountBodySchema.safeParse(sent(changeRefundOf(REFUND)).body).success).toBe(true);
  });

  it('names what was given on another refund, and offers what is left, once a payment is refused for it', () => {
    const refund = { ...REFUND, left: 1_000, heldElsewhere: 2_000 };
    const refused = (details: object) => new FinanceApiError(409, C.MORE_THAN_OWED, details);

    expect(payRefundOf(refundNowOf(refused({ refund })) ?? REFUND).fields.amount?.initial).toBe('1000');
    expect(givenElsewhereWordsOf(refused({ refund }), String)).toMatchObject({ values: { amount: '2000' } });
    expect(givenElsewhereWordsOf(refused({ refund: REFUND }), String)).toBeUndefined();
    expect(givenElsewhereWordsOf(new TypeError('offline'), String)).toBeUndefined();
  });

  it('says why less is to pay, and what is left for the whole order once it has several refunds', () => {
    const words = (change: Partial<RefundView>) => elsewhereWordsOf({ ...REFUND, ...change }, String);

    expect(words({})).toBeUndefined();
    expect(words({ left: 0, heldElsewhere: 2_000, leftForOrder: -500 })).toEqual({
      ...{ id: 'finance.held-elsewhere', values: { amount: '2000', rest: '0' } },
    });
    expect(words({ left: -2_000, leftForOrder: -1_500 })).toEqual({
      ...{ id: 'finance.get-back-for-order', values: { rest: '1500' } },
    });
  });

  it('corrects the payment it names', () => {
    const entry: DueEntryView = {
      ...{ id: '31', kind: 'payment', amount: 1_000, occurredAt: ENTRY.occurredAt, walletId: '9' },
      ...{ method: 'cash', correctsId: null, actorId: '3', note: null },
    };

    expect(sent(correctRefundOf(REFUND, entry)).body).toMatchObject({
      kind: 'correction',
      correctsId: '31',
      amount: 500,
    });
  });
});

const LOST: CompensationView = {
  ...{ id: '6', storeId: '1', codOrderId: '71', orderNumber: null, parcelId: '4', carrierAccountId: '8' },
  ...{ lostAt: '2026-12-01T10:00:00.000Z', state: 'owed', isReversed: false, amount: null, received: 0 },
  ...{ givenBack: 0, kept: 0, left: null, entries: [] },
};

describe('a lost parcel in the dialogs', () => {
  it('offers the money received as the expected amount until one is typed', () => {
    const initials = [LOST, { ...LOST, received: 4_000 }, { ...LOST, received: 4_000, amount: 5_000 }].map(
      (compensation) => expectOf(compensation).fields.amount?.initial,
    );

    expect(initials).toEqual(['', '4000', '5000']);
    expect(sent(expectOf(LOST)).body).toMatchObject({ kind: 'amount', seen: null });
    expect(compensationAmountBodySchema.safeParse(sent(expectOf(LOST)).body).success).toBe(true);
  });

  it('gives money back out of a wallet or from the next payout, and keeps it with a note', () => {
    const found = { ...LOST, isReversed: true, received: 4_000, left: 4_000 };
    const bodies = [sent(giveBackOf(found)).body, sent(giveBackOf(found), { walletId: null }).body];

    expect(giveBackOf(found).fields.amount?.initial).toBe('4000');
    expect(bodies.map((body) => compensationGivenBackBodySchema.safeParse(body).success)).toEqual([true, true]);
    expect(compensationKeptBodySchema.safeParse(sent(keepOf(found)).body).success).toBe(true);
    expect(keepOf(found).fields.note).toBe('needed');
  });

  it('never offers the money to give back as money still to receive', () => {
    expect(receiveOf({ ...LOST, isReversed: true, left: 4_000 }).fields.amount?.initial).toBe('');
    expect(receiveOf({ ...LOST, amount: 3_000, left: 3_000 }).fields.amount?.initial).toBe('3000');
  });
});

it('tells where a lost parcel stands, and what was already received for it', () => {
  const standing = (isReversed: boolean, amount: number | null, received: number) =>
    standingIdOf({ isReversed, amount, received });

  expect([standing(true, null, 0), standing(true, null, 50)]).toEqual([
    'finance.not-lost',
    'finance.not-lost-received',
  ]);
  expect([standing(false, null, 0), standing(false, null, 4_000), standing(false, 4_000, 0)]).toEqual([
    'finance.enter-expected',
    'finance.enter-expected-received',
    undefined,
  ]);
});
