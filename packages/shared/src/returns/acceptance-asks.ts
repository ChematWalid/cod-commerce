import { type GoodsFacts, goodsPlaceOf } from '../orders/goods-place';
import type { TrackingStatus } from '../statuses/tracking-statuses';
import type { AcceptanceForm } from './acceptance';

/** What staff can say of an order whose parcel ended: what was kept, or only the cash once it came back; null for neither. */
export function acceptanceAsksOf(order: GoodsFacts): AcceptanceForm['asks'] | null {
  const place = goodsPlaceOf(order);
  if (place === 'delivered') return 'kept-units';
  return place === 'back' && order.returnedAt !== null && order.deliveredAt === null ? 'cash-only' : null;
}

export interface EndedOrderFacts extends GoodsFacts {
  readonly trackingStatus: string | null;
}

const STAGES_TO_ASK_AT: readonly string[] = ['delivered', 'returned'] satisfies readonly TrackingStatus[];

/** Whether staff can say it now: a live parcel's stage decides, an order without a parcel goes by its own facts. */
export const takesAcceptance = (order: EndedOrderFacts): boolean =>
  acceptanceAsksOf(order) !== null &&
  (order.trackingStatus === null || STAGES_TO_ASK_AT.includes(order.trackingStatus));
