import { randomUUID } from 'node:crypto';
import { FINANCE_ERROR_CODES as C, FINANCE_ROUTES as R } from '@cod/shared';
import type { CarrierCall, SweptCarrierRoute } from './carriers-sweep';
import type { FinanceRows } from './finance-rows';

const NEEDS_EVERY_STORE = { status: 403, code: 'FORBIDDEN' } as const;

const payment = (refundId: string, walletId: string): CarrierCall => ({
  path: R.refundEntries.replace(':id', refundId),
  body: {
    ...{ kind: 'payment', amount: 1, walletId, method: 'cash', occurredAt: '2026-01-15T10:00:00Z' },
    idempotencyKey: randomUUID(),
  },
});

export const REFUND_SWEEP: readonly SweptCarrierRoute<FinanceRows>[] = [
  {
    method: 'GET',
    route: R.refunds,
    call: () => ({ path: R.refunds }),
    foreign: [],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  {
    method: 'POST',
    route: R.refundEntries,
    call: ({ refundId, walletId }) => payment(refundId, walletId),
    foreign: [
      {
        label: 'their refund',
        call: (own, theirs) => payment(theirs.refundId, own.walletId),
        refusal: { status: 404, code: C.REFUND_NOT_FOUND },
      },
      {
        label: 'from their wallet',
        call: (own, theirs) => payment(own.refundId, theirs.walletId),
        refusal: { status: 404, code: C.WALLET_NOT_FOUND },
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
];
