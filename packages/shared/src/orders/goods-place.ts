import type { CodOrderState } from './status-map';

export type GoodsPlace = 'back' | 'delivered' | 'lost' | 'away';

export interface GoodsFacts {
  readonly status: CodOrderState;
  readonly deliveredAt: Date | null;
  readonly returnedAt: Date | null;
  readonly lostAt: Date | null;
}

/** Where an order's goods are: what its parcel did wins over the status, which staff may have moved by hand (R18). */
export function goodsPlaceOf({ status, deliveredAt, returnedAt, lostAt }: GoodsFacts): GoodsPlace {
  if (lostAt !== null) return 'lost';
  if (returnedAt !== null) return 'back';
  if (deliveredAt !== null) return 'delivered';
  if (status === 'Returned') return 'back';
  return status === 'Delivered' ? 'delivered' : 'away';
}

/** SQL twin of {@link goodsPlaceOf} over `alias`, a `cod_order` row. */
export const goodsPlaceSql = (alias: string): string =>
  `CASE WHEN ${alias}."lostAt" IS NOT NULL THEN 'lost'
    WHEN ${alias}."returnedAt" IS NOT NULL THEN 'back'
    WHEN ${alias}."deliveredAt" IS NOT NULL THEN 'delivered'
    WHEN ${alias}."status" = 'Returned' THEN 'back'
    WHEN ${alias}."status" = 'Delivered' THEN 'delivered'
    ELSE 'away' END`;
