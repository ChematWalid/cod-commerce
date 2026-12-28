import type { CodOrderState } from './status-map';

export type GoodsPlace = 'back' | 'delivered' | 'away';

export interface GoodsFacts {
  readonly status: CodOrderState;
  readonly deliveredAt: Date | null;
  readonly returnedAt: Date | null;
}

/** Where an order's goods are: what its parcel did wins over the status, which staff may have moved by hand (R18). */
export function goodsPlaceOf({ status, deliveredAt, returnedAt }: GoodsFacts): GoodsPlace {
  if (returnedAt !== null) return 'back';
  if (deliveredAt !== null) return 'delivered';
  if (status === 'Returned') return 'back';
  return status === 'Delivered' ? 'delivered' : 'away';
}
