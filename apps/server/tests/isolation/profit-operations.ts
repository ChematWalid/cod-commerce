import { FINANCE_ERROR_CODES, PROFIT_ROUTES as R } from '@cod/shared';
import type { CarrierCall, SweptCarrierRoute } from './carriers-sweep';
import type { FinanceRows } from './finance-rows';

const ofRange = (route: string, query: Readonly<Record<string, string>> = {}): CarrierCall => ({
  path: `${route}?${new URLSearchParams({ from: '2026-12-01', to: '2026-12-31', ...query }).toString()}`,
});

const reporting = (route: string): SweptCarrierRoute<FinanceRows> => ({
  method: 'GET',
  route,
  call: () => ofRange(route),
  foreign: [
    {
      label: 'their store',
      call: (_own, { storeId }) => ofRange(route, { storeId }),
      refusal: { status: 404, code: FINANCE_ERROR_CODES.STORE_NOT_FOUND },
    },
  ],
  secondStoreMember: { status: 403, code: 'FORBIDDEN' },
});

const ofProduct = (route: string): SweptCarrierRoute<FinanceRows> => {
  const at = ({ productId }: FinanceRows) => ofRange(route.replace(':id', productId));
  return {
    ...reporting(route),
    call: at,
    foreign: [
      {
        label: 'their product',
        call: (_own, theirs) => at(theirs),
        refusal: { status: 404, code: FINANCE_ERROR_CODES.PRODUCT_NOT_FOUND },
      },
    ],
  };
};

export const PROFIT_SWEEP: readonly SweptCarrierRoute<FinanceRows>[] = [
  reporting(R.report),
  reporting(R.health),
  reporting(R.changes),
  reporting(R.products),
  ofProduct(R.wilayas),
  ofProduct(R.ads),
];
