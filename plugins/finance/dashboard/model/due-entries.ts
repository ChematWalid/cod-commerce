import { type DueEntryKind, type DueEntryView, FINANCE_ROUTES as R, isolateLtr, type RefundView } from '@cod/shared';
import { amountTextOf, HOME_CURRENCY } from './amount';
import type { Entry, EntrySpec } from './entry';

type EntryLabels = Readonly<Record<DueEntryKind, string>>;

export const REFUND_ENTRY_IDS: EntryLabels = {
  proposal: 'finance.entry-worked-out',
  amount: 'finance.entry-set-to',
  payment: 'finance.entry-paid',
  correction: 'finance.entry-corrected',
  reversed: 'finance.entry-not-lost',
  'given-back': 'finance.entry-given-back',
  kept: 'finance.entry-kept',
};
const refundPath = ({ id }: RefundView): string => R.refundEntries.replace(':id', id);
const typed = (amount: number | null): string => (amount === null ? '' : amountTextOf(amount, HOME_CURRENCY));

const paymentOf = ({ amount, walletId, method, occurredAt, note }: Entry) => ({
  ...{ kind: 'payment', amount, walletId, method, occurredAt, note },
});

const orderOf = ({ orderNumber, codOrderId }: Pick<RefundView, 'orderNumber' | 'codOrderId'>) => ({
  number: isolateLtr(orderNumber ?? codOrderId),
});

export const payRefundOf = (refund: RefundView): EntrySpec => ({
  title: { id: 'finance.pay-refund-of', values: orderOf(refund) },
  ...{ body: { id: 'finance.pay-refund-body' }, saveId: 'finance.pay', savedId: 'finance.refund-paid' },
  fields: {
    wallet: { labelId: 'finance.out-of-wallet', isHomeOnly: true },
    amount: { labelId: 'finance.amount', initial: typed(refund.left) },
    ...{ method: true, when: true, note: 'free' },
  },
  write: (entry) => ({ path: refundPath(refund), body: paymentOf(entry) }),
});

export const changeRefundOf = (refund: RefundView): EntrySpec => ({
  title: { id: 'finance.change-refund-of', values: orderOf(refund) },
  body: { id: 'finance.change-refund-body' },
  ...{ saveId: 'finance.save', savedId: 'finance.refund-changed' },
  fields: {
    amount: { labelId: 'finance.amount-to-refund', initial: typed(refund.amount), mayBeZero: true },
    note: 'needed',
  },
  write: ({ amount, note }) => ({
    path: refundPath(refund),
    body: { kind: 'amount', amount, seen: refund.proposed, note },
  }),
});

const correctionOf = (path: string, { id }: DueEntryView): EntrySpec => ({
  ...{ title: { id: 'finance.correct-entry' }, body: { id: 'finance.correct-entry-body' } },
  ...{ saveId: 'finance.save', savedId: 'finance.entry-put-right' },
  fields: { amount: { labelId: 'finance.take-off' }, note: 'needed' },
  write: ({ amount, note }) => ({ path, body: { kind: 'correction', correctsId: id, amount, note } }),
});

export const correctRefundOf = (refund: RefundView, entry: DueEntryView): EntrySpec =>
  correctionOf(refundPath(refund), entry);
