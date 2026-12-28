import { type GoodsFacts, goodsPlaceOf } from '@cod/shared';

export interface SentGoods extends GoodsFacts {
  readonly isCounted: boolean;
  readonly outQty: number;
  readonly lostQty: number;
  readonly restockedQty: number;
  readonly damagedQty: number;
  readonly writtenOffQty: number;
  readonly missingInParcelQty: number;
}

export function atCarrierOf(goods: SentGoods): number {
  if (!goods.isCounted || goods.status === 'Cancelled') return 0;
  if (goodsPlaceOf(goods) === 'delivered') return goods.missingInParcelQty;
  return goods.outQty - goods.restockedQty - goods.damagedQty - goods.writtenOffQty - goods.lostQty;
}
