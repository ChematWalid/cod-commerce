import {
  type CarrierCashView,
  type CarrierChargeKind,
  type CarrierChargeView,
  type CollectionDifferenceKind,
  type CollectionView,
  FINANCE_ROUTES as R,
  isolateName,
  HOME_CURRENCY,
  type Sign,
} from '@cod/shared';
import { amountTextOf } from './amount';
import type { EntrySpec } from './entry';

export const CHARGE_KIND_IDS: Readonly<Record<CarrierChargeKind, string>> = {
  'return-fee': 'finance.charge-return-fee',
  'fee-correction': 'finance.charge-fee-correction',
  'fee-reversed': 'finance.charge-fee-reversed',
  'payout-owed-back': 'finance.charge-payout-owed-back',
  'payout-owed-back-correction': 'finance.charge-payout-owed-back-correction',
  'compensation-returned': 'finance.charge-compensation-returned',
  'compensation-correction': 'finance.charge-compensation-correction',
  'settled-by-collection': 'finance.charge-settled-by-collection',
  'paid-in-cash': 'finance.charge-paid-in-cash',
  undo: 'finance.type-undo',
};

export const CHARGE_MOVES = {
  plus: 'finance.adds-to-owed',
  minus: 'finance.takes-off-owed',
  none: '',
} as const satisfies Readonly<Record<Sign, string>>;

export const DIFFERENCE_IDS: Readonly<Record<CollectionDifferenceKind, string>> = {
  'delivery-fees': 'finance.reason-delivery-fees',
  'missing-parcels': 'finance.reason-missing-parcels',
  'before-tracking': 'finance.reason-before-tracking',
  other: 'finance.reason-other',
  mixed: 'finance.reason-mixed',
};

export type ChargeJob = 'bill' | 'forgive' | 'undo' | 'lost-parcel';

const JOB_OF: Partial<Readonly<Record<CarrierChargeKind, ChargeJob>>> = {
  'return-fee': 'bill',
  'payout-owed-back': 'forgive',
  'paid-in-cash': 'undo',
  'compensation-returned': 'lost-parcel',
  'compensation-correction': 'lost-parcel',
};

export function jobOf({ id, kind }: CarrierChargeView, rows: readonly CarrierChargeView[]): ChargeJob | undefined {
  const isUndone = rows.some(({ kind: other, aboutEntryId }) => other === 'undo' && aboutEntryId === id);
  return isUndone ? undefined : JOB_OF[kind];
}

const ofCarrier = (route: string, carrierId: string, entryId = ''): string =>
  route.replace(':agentId', carrierId).replace(':entryId', entryId);

export const payChargesOf = ({ carrierAccountId, name, openCharges }: CarrierCashView): EntrySpec => ({
  title: { id: 'finance.pay-charges-of', values: { name: isolateName(name) } },
  ...{ body: { id: 'finance.pay-charges-body' }, saveId: 'finance.pay', savedId: 'finance.charges-paid' },
  fields: {
    wallet: { labelId: 'finance.out-of-wallet', isHomeOnly: true },
    amount: { labelId: 'finance.amount', initial: amountTextOf(Number(openCharges), HOME_CURRENCY) },
    note: 'free',
  },
  write: ({ walletId, amount, note }) => ({
    path: ofCarrier(R.chargePayments, carrierAccountId),
    body: { walletId, amount, note },
  }),
});

const correction =
  (carrierId: string, { id }: CarrierChargeView): EntrySpec['write'] =>
  ({ amount, note }) => ({ path: ofCarrier(R.chargeCorrection, carrierId, id), body: { amount, note } });

export const billAnotherOf = (carrierId: string, charge: CarrierChargeView): EntrySpec => ({
  ...{ title: { id: 'finance.billed-another' }, body: { id: 'finance.billed-another-body' } },
  ...{ saveId: 'finance.save', savedId: 'finance.charge-corrected' },
  fields: { amount: { labelId: 'finance.really-billed', mayBeZero: true }, note: 'needed' },
  write: correction(carrierId, charge),
});

export const forgiveOf = (carrierId: string, charge: CarrierChargeView): EntrySpec => ({
  ...{ title: { id: 'finance.not-asked-back' }, body: { id: 'finance.not-asked-back-body' } },
  ...{ saveId: 'finance.save', savedId: 'finance.charge-corrected' },
  fields: { amount: { labelId: 'finance.still-asked-back', initial: '0', mayBeZero: true }, note: 'needed' },
  write: correction(carrierId, charge),
});

const undoOf = (path: string, words: Pick<EntrySpec, 'title' | 'body' | 'savedId'>): EntrySpec => ({
  ...words,
  ...{ saveId: 'finance.undo', fields: { note: 'needed' } },
  write: ({ note }) => ({ path, body: { note } }),
});

export const undoPaymentOf = (carrierId: string, { id }: CarrierChargeView): EntrySpec =>
  undoOf(ofCarrier(R.chargeUndo, carrierId, id), {
    ...{ title: { id: 'finance.undo-payment' }, body: { id: 'finance.undo-payment-body' } },
    savedId: 'finance.payment-undone',
  });

export const undoCollectionOf = ({ id }: CollectionView): EntrySpec =>
  undoOf(R.collectionUndo.replace(':collectionId', id), {
    ...{ title: { id: 'finance.undo-collection' }, body: { id: 'finance.undo-collection-body' } },
    savedId: 'finance.collection-undone',
  });

export const returnFeeOf = (returnFee: number): EntrySpec => ({
  ...{ title: { id: 'finance.return-fee' }, body: { id: 'finance.return-fee-body' } },
  ...{ saveId: 'finance.save', savedId: 'finance.return-fee-saved' },
  fields: {
    amount: { labelId: 'finance.amount', initial: amountTextOf(returnFee, HOME_CURRENCY), mayBeZero: true },
  },
  write: ({ amount }) => ({ path: R.settings, method: 'PUT', body: { returnFee: amount } }),
});
