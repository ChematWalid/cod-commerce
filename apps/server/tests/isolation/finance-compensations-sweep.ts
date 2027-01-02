import { randomUUID } from 'node:crypto';
import { FINANCE_ERROR_CODES as C, FINANCE_ROUTES as R } from '@cod/shared';
import type { CarrierCall, SweptCarrierRoute } from './carriers-sweep';
import type { FinanceRows } from './finance-rows';

const NEEDS_EVERY_STORE = { status: 403, code: 'FORBIDDEN' } as const;

const received = (compensationId: string, walletId: string): CarrierCall => ({
  path: R.compensationEntries.replace(':id', compensationId),
  body: {
    ...{ kind: 'payment', amount: 1, walletId, method: 'cash', occurredAt: '2026-01-15T10:00:00Z' },
    idempotencyKey: randomUUID(),
  },
});

export const COMPENSATION_SWEEP: readonly SweptCarrierRoute<FinanceRows>[] = [
  {
    method: 'GET',
    route: R.compensations,
    call: () => ({ path: R.compensations }),
    foreign: [],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  {
    method: 'POST',
    route: R.compensationEntries,
    call: ({ compensationId, walletId }) => received(compensationId, walletId),
    foreign: [
      {
        label: 'their compensation',
        call: (own, theirs) => received(theirs.compensationId, own.walletId),
        refusal: { status: 404, code: C.COMPENSATION_NOT_FOUND },
      },
      {
        label: 'their refund',
        call: (own, theirs) => received(theirs.refundId, own.walletId),
        refusal: { status: 404, code: C.COMPENSATION_NOT_FOUND },
      },
      {
        label: 'into their wallet',
        call: (own, theirs) => received(own.compensationId, theirs.walletId),
        refusal: { status: 404, code: C.WALLET_NOT_FOUND },
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
];
