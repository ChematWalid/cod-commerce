import {
  type CompensationView,
  type DueEntryKind,
  type DueEntryView,
  FINANCE_ROUTES as R,
  isolateLtr,
  type RefundView,
  type Words,
  HOME_CURRENCY,
} from '@cod/shared';
import { amountTextOf } from './amount';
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
export const COMPENSATION_ENTRY_IDS: EntryLabels = {
  ...REFUND_ENTRY_IDS,
  amount: 'finance.entry-expected',
  payment: 'finance.entry-received',
};

export function standingIdOf({
  isReversed,
  amount,
  received,
}: Pick<CompensationView, 'isReversed' | 'amount' | 'received'>): string | undefined {
  if (isReversed) return received > 0 ? 'finance.not-lost-received' : 'finance.not-lost';
  if (amount !== null) return undefined;
  return received > 0 ? 'finance.enter-expected-received' : 'finance.enter-expected';
}

type Elsewhere = Pick<RefundView, 'left' | 'heldElsewhere' | 'leftForOrder'>;

export function elsewhereWordsOf(
  { left, heldElsewhere, leftForOrder }: Elsewhere,
  money: (amount: number) => string,
): Words | undefined {
  if (leftForOrder === null) return undefined;
  if (heldElsewhere > 0) {
    const values = { amount: money(heldElsewhere), rest: money(Math.max(leftForOrder, 0)) };
    return { id: 'finance.held-elsewhere', values };
  }
  if (left >= 0) return undefined;
  return { id: 'finance.get-back-for-order', values: { rest: money(Math.max(-leftForOrder, 0)) } };
}

const refundPath = ({ id }: RefundView): string => R.refundEntries.replace(':id', id);
const compensationPath = ({ id }: CompensationView): string => R.compensationEntries.replace(':id', id);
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

export const correctCompensationOf = (compensation: CompensationView, entry: DueEntryView): EntrySpec =>
  correctionOf(compensationPath(compensation), entry);

export const expectOf = (compensation: CompensationView): EntrySpec => {
  const { amount, received } = compensation;
  const offered = amount ?? (received > 0 ? received : null);
  return {
    title: { id: 'finance.expect-of', values: orderOf(compensation) },
    ...{ body: { id: 'finance.expect-body' }, saveId: 'finance.save', savedId: 'finance.expected-saved' },
    fields: {
      amount: { labelId: 'finance.expected-amount', initial: typed(offered), mayBeZero: true },
      note: 'free',
    },
    write: ({ amount: expected, note }) => ({
      path: compensationPath(compensation),
      body: { kind: 'amount', amount: expected, seen: amount, note },
    }),
  };
};

export const receiveOf = (compensation: CompensationView): EntrySpec => ({
  title: { id: 'finance.receive-of', values: orderOf(compensation) },
  ...{ body: { id: 'finance.receive-body' }, saveId: 'finance.receive', savedId: 'finance.received-saved' },
  fields: {
    wallet: { labelId: 'finance.into-wallet', isHomeOnly: true },
    amount: { labelId: 'finance.amount', initial: compensation.isReversed ? '' : typed(compensation.left || null) },
    ...{ method: true, when: true, note: 'free' },
  },
  write: (entry) => ({ path: compensationPath(compensation), body: paymentOf(entry) }),
});

export const giveBackOf = (compensation: CompensationView): EntrySpec => ({
  title: { id: 'finance.give-back-of', values: orderOf(compensation) },
  ...{ body: { id: 'finance.give-back-body' }, saveId: 'finance.give-back', savedId: 'finance.given-back-saved' },
  fields: {
    wallet: { labelId: 'finance.out-of-wallet', isHomeOnly: true, noneId: 'finance.from-next-payout' },
    amount: { labelId: 'finance.amount', initial: typed(compensation.left) },
    ...{ when: true, note: 'free' },
  },
  write: ({ amount, walletId, occurredAt, note }) => ({
    path: compensationPath(compensation),
    body: { kind: 'given-back', amount, walletId, occurredAt, note },
  }),
});

export const keepOf = (compensation: CompensationView): EntrySpec => ({
  title: { id: 'finance.keep-of', values: orderOf(compensation) },
  ...{ body: { id: 'finance.keep-body' }, saveId: 'finance.save', savedId: 'finance.kept-saved' },
  fields: { amount: { labelId: 'finance.amount', initial: typed(compensation.left) }, note: 'needed' },
  write: ({ amount, note }) => ({ path: compensationPath(compensation), body: { kind: 'kept', amount, note } }),
});
