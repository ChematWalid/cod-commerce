import type { AgreedDeliveries, AgreedDelivery, AgreedGoods } from '@cod/shared';
import type { OrderRelease } from '../domain/engine/order-usage';
import type { ContentsCheck } from './line-problems';
import type { ScopedQuoteOptions } from './pricing.service';

/** How a cart is evaluated: the quote's add-on placement and, when re-pricing an order, its own uses (D2427). */
export interface Evaluation {
  readonly options: ScopedQuoteOptions;
  readonly release: OrderRelease | null;
  readonly contents: ContentsCheck['contents'];
  readonly held: AgreedGoods;
  readonly delivery: AgreedDelivery | null;
}

export const NO_AGREED_DELIVERY: AgreedDeliveries = { current: null, next: null };
