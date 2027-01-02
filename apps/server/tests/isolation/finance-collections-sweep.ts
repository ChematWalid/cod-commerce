import { createHash, randomUUID } from 'node:crypto';
import { FINANCE_ERROR_CODES as C, FINANCE_ROUTES as R } from '@cod/shared';
import type { CarrierCall, Refusal, SweptCarrierRoute } from './carriers-sweep';
import type { FinanceRows } from './finance-rows';

export const OPEN_CHARGES = 150;
const CHARGE_ENTRIES = 2;
export const KEY_OF_NO_ORDER_HELD = [createHash('sha256').update('').digest('hex'), OPEN_CHARGES, CHARGE_ENTRIES].join(
  '.',
);

type Route = SweptCarrierRoute<FinanceRows>;

const NO_WALLET: Refusal = { status: 404, code: C.WALLET_NOT_FOUND };
const NO_CARRIER: Refusal = { status: 404, code: C.CARRIER_NOT_FOUND };
const NO_COLLECTION: Refusal = { status: 404, code: C.COLLECTION_NOT_FOUND };
const NEEDS_EVERY_STORE: Refusal = { status: 403, code: 'FORBIDDEN' };

const heldOrders = ({ carrierId }: FinanceRows): CarrierCall => ({
  path: R.heldOrders.replace(':agentId', carrierId),
});

const payout = (deliveryAgentId: string, walletId: string): CarrierCall => ({
  path: R.collections,
  body: {
    ...{
      deliveryAgentId,
      walletId,
      heldKey: KEY_OF_NO_ORDER_HELD,
      amount: 1,
      charges: 0,
      idempotencyKey: randomUUID(),
    },
    differences: [{ category: 'before-tracking', amount: 1 }],
  },
});

const preview = ({ carrierId }: FinanceRows): CarrierCall => ({
  path: R.collectionPreview,
  body: { deliveryAgentId: carrierId, heldKey: KEY_OF_NO_ORDER_HELD },
});

const openingPreview = ({ carrierId }: FinanceRows): CarrierCall => ({
  path: R.collectionPreview,
  body: { deliveryAgentId: carrierId, deliveredBefore: '2026-01-01', heldKey: KEY_OF_NO_ORDER_HELD },
});

const openingBalance = ({ carrierId }: FinanceRows): CarrierCall => ({
  path: R.openingBalance,
  body: {
    ...{ deliveryAgentId: carrierId, deliveredBefore: '2026-01-01', heldKey: KEY_OF_NO_ORDER_HELD, note: 'before' },
    idempotencyKey: randomUUID(),
  },
});

const undo = ({ collectionId }: FinanceRows): CarrierCall => ({
  path: R.collectionUndo.replace(':collectionId', collectionId),
  body: { note: 'counted twice', idempotencyKey: randomUUID() },
});

const list = (route: string): Route => ({
  method: 'GET',
  route,
  call: () => ({ path: route }),
  foreign: [],
  secondStoreMember: NEEDS_EVERY_STORE,
});

const naming = (
  method: Route['method'],
  route: string,
  call: (rows: FinanceRows) => CarrierCall,
  { label, refusal }: { readonly label: string; readonly refusal: Refusal },
): Route => ({
  method,
  route,
  call,
  foreign: [{ label, call: (_own, theirs) => call(theirs), refusal }],
  secondStoreMember: NEEDS_EVERY_STORE,
});

const THEIR_CARRIER = { label: 'their carrier', refusal: NO_CARRIER };

export const COLLECTION_SWEEP: readonly Route[] = [
  list(R.cashSummary),
  naming('GET', R.heldOrders, heldOrders, THEIR_CARRIER),
  list(R.payouts),
  {
    method: 'POST',
    route: R.collections,
    call: ({ carrierId, walletId }) => payout(carrierId, walletId),
    foreign: [
      {
        label: 'their carrier',
        call: (own, theirs) => payout(theirs.carrierId, own.walletId),
        refusal: NO_CARRIER,
      },
      {
        label: 'into their wallet',
        call: (own, theirs) => payout(own.carrierId, theirs.walletId),
        refusal: NO_WALLET,
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  {
    method: 'POST',
    route: R.collectionPreview,
    call: preview,
    foreign: [
      { ...THEIR_CARRIER, call: (_own, theirs) => preview(theirs) },
      {
        ...THEIR_CARRIER,
        label: 'the opening balance of their carrier',
        call: (_own, theirs) => openingPreview(theirs),
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  naming('POST', R.openingBalance, openingBalance, THEIR_CARRIER),
  naming('POST', R.collectionUndo, undo, { label: 'their payout', refusal: NO_COLLECTION }),
];
