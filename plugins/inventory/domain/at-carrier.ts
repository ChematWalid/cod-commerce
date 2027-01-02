import { type GoodsFacts, goodsPlaceOf } from '@cod/shared';

export interface SentGoods extends GoodsFacts {
  readonly isCounted: boolean;
  readonly outQty: number;
  readonly restockedQty: number;
  readonly damagedQty: number;
  readonly writtenOffQty: number;
  readonly missingInParcelQty: number;
  readonly refusedOnTheWayQty: number;
}

export function atCarrierOf(goods: SentGoods): number {
  if (!goods.isCounted || goods.status === 'Cancelled') return 0;
  const place = goodsPlaceOf(goods);
  if (place === 'lost') return 0;
  if (place === 'delivered') return goods.missingInParcelQty + goods.refusedOnTheWayQty;
  return goods.outQty - goods.restockedQty - goods.damagedQty - goods.writtenOffQty;
}
