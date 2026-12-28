import { type CodOrderState, type GoodsFacts, goodsPlaceOf, UNSHIPPED_STATES } from '@cod/shared';

export interface SentGoods extends GoodsFacts {
  readonly isCounted: boolean;
  readonly outQty: number;
  readonly lostQty: number;
  readonly restockedQty: number;
  readonly damagedQty: number;
  readonly writtenOffQty: number;
  readonly missingInParcelQty: number;
}

const TAKEN_BACK_STATES: readonly CodOrderState[] = [...UNSHIPPED_STATES, 'Cancelled'];

export function atCarrierOf(goods: SentGoods): number {
  if (!goods.isCounted || TAKEN_BACK_STATES.includes(goods.status)) return 0;
  if (goodsPlaceOf(goods) === 'delivered') return goods.missingInParcelQty;
  return goods.outQty - goods.restockedQty - goods.damagedQty - goods.writtenOffQty - goods.lostQty;
}
