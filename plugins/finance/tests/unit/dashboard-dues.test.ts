import {
  type DueEntryView,
  duePaymentBodySchema,
  FINANCE_ERROR_CODES as C,
  refundAmountBodySchema,
  type RefundView,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { changeRefundOf, correctRefundOf, payRefundOf } from '../../dashboard/model/due-entries';
import type { Entry, EntrySpec } from '../../dashboard/model/entry';
import { FinanceApiError, refundNowOf } from '../../dashboard/model/errors';

const REFUND: RefundView = {
  ...{ id: '5', storeId: '1', codOrderId: '70', orderNumber: '1070', returnId: '3', dueAt: '2026-12-01T10:00:00.000Z' },
  ...{ state: 'owed', proposed: 3_000, ceiling: null, toReview: false, amount: 3_000, paid: 1_000, left: 2_000 },
  entries: [],
};
const ENTRY: Entry = {
  ...{ amount: 500, walletId: '9', toWalletId: '', method: 'cash', currency: 'DZD', name: '' },
  ...{ occurredAt: '2026-12-02T10:00:00.000Z', note: 'agreed' },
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
