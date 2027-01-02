import { PACKAGING_ROUTES as P } from '@cod/shared';
import type { InventoryRows } from './inventory-rows';
import { keyed, NO_PACKAGED_PRODUCT, NO_PACKAGING, type Route } from './inventory-sweep';

const ofPackaging = (method: Route['method'], route: string, body: Readonly<Record<string, unknown>>): Route => {
  const call = ({ packagingId }: InventoryRows) => ({ path: route.replace(':id', packagingId), body, ...keyed() });
  return {
    method,
    route,
    call,
    foreign: [{ label: 'their packaging', call: (_own, theirs) => call(theirs), refusal: NO_PACKAGING }],
    secondStoreMember: NO_PACKAGING,
  };
};

export const packagingFor = (productId: string) => ({
  name: 'Small box',
  price: 50,
  quantity: 5,
  productIds: [productId],
});
const packing = ({ productId }: InventoryRows) => ({ path: P.all, body: packagingFor(productId), ...keyed() });

export const PACKAGING_SWEEP: readonly Route[] = [
  { method: 'GET', route: P.all, call: () => ({ path: P.all }), foreign: [], secondStoreMember: null },
  {
    method: 'POST',
    route: P.all,
    call: packing,
    foreign: [{ label: 'their product', call: (_own, theirs) => packing(theirs), refusal: NO_PACKAGED_PRODUCT }],
    secondStoreMember: NO_PACKAGED_PRODUCT,
  },
  ofPackaging('PATCH', P.one, { name: 'Taken over' }),
  ofPackaging('POST', P.adjust, { delta: 1, reason: 'correction' }),
];
