import { randomUUID } from 'node:crypto';
import { FINANCE_ERROR_CODES as C, FINANCE_ROUTES as R } from '@cod/shared';
import { COLLECTION_SWEEP } from './finance-collections-sweep';
import { COMPENSATION_SWEEP } from './finance-compensations-sweep';
import { COST_SWEEP } from './finance-costs-sweep';
import { REFUND_SWEEP } from './finance-refunds-sweep';
import type { CarrierCall, Refusal, SweptCarrierRoute } from './carriers-sweep';
import type { FinanceRows } from './finance-rows';

type Route = SweptCarrierRoute<FinanceRows>;

const NO_WALLET: Refusal = { status: 404, code: C.WALLET_NOT_FOUND };
const NO_CARRIER: Refusal = { status: 404, code: C.CARRIER_NOT_FOUND };
const NO_CHARGE: Refusal = { status: 404, code: C.CHARGE_NOT_FOUND };
const NOT_A_FIELD: Refusal = { status: 422, code: C.INVALID_INPUT };
const NEEDS_EVERY_STORE: Refusal = { status: 403, code: 'FORBIDDEN' };

export const once = (body: Readonly<Record<string, unknown>>) => ({ ...body, idempotencyKey: randomUUID() });

const reading = (route: string, path = route): Route => ({
  method: 'GET',
  route,
  call: () => ({ path }),
  foreign: [],
  secondStoreMember: NEEDS_EVERY_STORE,
});

const naming = (method: Route['method'], route: string, call: (rows: FinanceRows) => CarrierCall): Route => ({
  method,
  route,
  call,
  foreign: [{ label: 'their wallet', call: (_own, theirs) => call(theirs), refusal: NO_WALLET }],
  secondStoreMember: NEEDS_EVERY_STORE,
});

const byWallet = (method: Route['method'], route: string, body: Readonly<Record<string, unknown>>): Route =>
  naming(method, route, ({ walletId }) => ({ path: route.replace(':id', walletId), body: once(body) }));

const transfer = (fromWalletId: string, toWalletId: string): CarrierCall => ({
  path: R.transfers,
  body: once({ fromWalletId, toWalletId, amount: 1 }),
});

const chargePayment = (carrierId: string, walletId: string): CarrierCall => ({
  path: R.chargePayments.replace(':agentId', carrierId),
  body: once({ walletId, amount: 1 }),
});

const byCharge = (route: string, entry: 'feeId' | 'paymentId', body: Readonly<Record<string, unknown>>): Route => {
  const call = (carrierId: string, entryId: string): CarrierCall => ({
    path: route.replace(':agentId', carrierId).replace(':entryId', entryId),
    body: once(body),
  });
  return {
    method: 'POST',
    route,
    call: (rows) => call(rows.carrierId, rows[entry]),
    foreign: [
      {
        label: 'their carrier and entry',
        call: (_own, theirs) => call(theirs.carrierId, theirs[entry]),
        refusal: NO_CARRIER,
      },
      { label: 'their entry', call: (own, theirs) => call(own.carrierId, theirs[entry]), refusal: NO_CHARGE },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  };
};

const CHARGE_SWEEP: readonly Route[] = [
  {
    method: 'GET',
    route: R.charges,
    call: ({ carrierId }) => ({ path: R.charges.replace(':agentId', carrierId) }),
    foreign: [
      {
        label: 'their carrier',
        call: (_own, { carrierId }) => ({ path: R.charges.replace(':agentId', carrierId) }),
        refusal: NO_CARRIER,
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  {
    method: 'POST',
    route: R.chargePayments,
    call: ({ carrierId, walletId }) => chargePayment(carrierId, walletId),
    foreign: [
      {
        label: 'their carrier',
        call: (own, theirs) => chargePayment(theirs.carrierId, own.walletId),
        refusal: NO_CARRIER,
      },
      {
        label: 'from their wallet',
        call: (own, theirs) => chargePayment(own.carrierId, theirs.walletId),
        refusal: NO_WALLET,
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  byCharge(R.chargeCorrection, 'feeId', { amount: 1, note: 'billed less' }),
  byCharge(R.chargeUndo, 'paymentId', { note: 'not paid' }),
];

const newWallet = { name: 'Swept', currency: 'DZD' };

export const FINANCE_SWEEP: readonly Route[] = [
  reading(R.wallets),
  {
    method: 'POST',
    route: R.wallets,
    call: () => ({ path: R.wallets, body: once(newWallet) }),
    foreign: [
      {
        label: 'their business named in the body',
        call: (_own, { businessId }) => ({ path: R.wallets, body: once({ ...newWallet, businessId }) }),
        refusal: NOT_A_FIELD,
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  byWallet('PATCH', R.wallet, { name: 'Taken over', archived: true }),
  byWallet('POST', R.balance, { actual: 1, seen: '0', note: 'counted' }),
  naming('POST', R.movements, ({ walletId }) => ({
    path: R.movements,
    body: once({ kind: 'spend', walletId, amount: 1 }),
  })),
  {
    method: 'POST',
    route: R.transfers,
    call: ({ walletId, otherWalletId }) => transfer(walletId, otherWalletId),
    foreign: [
      { label: 'to their wallet', call: (own, theirs) => transfer(own.walletId, theirs.walletId), refusal: NO_WALLET },
      {
        label: 'from their wallet',
        call: (own, theirs) => transfer(theirs.walletId, own.walletId),
        refusal: NO_WALLET,
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  naming('GET', R.transactions, ({ walletId }) => ({ path: `${R.transactions}?walletIds=${walletId}` })),
  ...CHARGE_SWEEP,
  ...COLLECTION_SWEEP,
  ...REFUND_SWEEP,
  ...COMPENSATION_SWEEP,
  ...COST_SWEEP,
  reading(R.moneyMap),
  reading(R.outlook, `${R.outlook}?days=30`),
  reading(R.settings),
  {
    method: 'PUT',
    route: R.settings,
    call: () => ({ path: R.settings, body: once({ returnFee: 1 }) }),
    foreign: [
      {
        label: 'their business named in the body',
        call: (_own, { businessId }) => ({ path: R.settings, body: once({ returnFee: 1, businessId }) }),
        refusal: NOT_A_FIELD,
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
];
