import type { GoodsFacts } from '../orders/goods-place';
import { type CollectedCashFacts, collectedCashOf, reachedBuyer } from './cash';

/** What became of an exchange's parcel (D5322): `void` is an exchange that did not happen. */
export type ExchangeOutcome = 'pending' | 'delivered' | 'void';

/** The facts of the exchange order that decide its outcome. */
export interface ExchangeFacts extends GoodsFacts {
  /** Set while a parcel is at a carrier: a cancelled order's may still be delivered. */
  readonly dispatchedAt: Date | null;
}

/** The outcome of an exchange, first match: one delivered and brought back later stays delivered (D5322). */
export function exchangeOutcomeOf(facts: ExchangeFacts): ExchangeOutcome {
  const { status, returnedAt, lostAt, dispatchedAt } = facts;
  if (reachedBuyer(facts)) return 'delivered';
  if (returnedAt !== null || lostAt !== null || status === 'Returned') return 'void';
  return status === 'Cancelled' && dispatchedAt === null ? 'void' : 'pending';
}

/** Where the money of an exchange stands: `due` once it was delivered, `void` when it did not happen (D5322). */
export type SettlementState = 'pending' | 'due' | 'void';

/** The money of an exchange, whole DZD; one of the two amounts is always 0. */
export interface ExchangeSettlement {
  readonly state: SettlementState;
  /** What the courier collects from the buyer. */
  readonly collect: number;
  /** What the merchant gives back to the buyer; due only once the exchange was delivered. */
  readonly owed: number;
}

/** What the money of an exchange is worked out from: its order's total, its frozen credit and its outcome. */
interface SettledExchange {
  readonly total: number;
  readonly credit: number;
  readonly outcome: ExchangeOutcome;
}

/** The one place that says what an exchange collects and owes (D5315); neither amount is ever stored. */
export function exchangeSettlementOf({ total, credit, outcome }: SettledExchange): ExchangeSettlement {
  if (outcome === 'void') return { state: 'void', collect: 0, owed: 0 };
  return {
    state: outcome === 'delivered' ? 'due' : 'pending',
    collect: Math.max(0, total - credit),
    owed: Math.max(0, credit - total),
  };
}

/** The facts of any order that say how much cash its courier collects. */
export interface CashFacts extends ExchangeFacts, CollectedCashFacts {}

/** Where the money of `order` stands, an exchange with this frozen `credit`; accepted in part, only that part counts. */
export const settlementOf = (order: CashFacts, credit: number): ExchangeSettlement =>
  exchangeSettlementOf({ total: order.acceptedTotal ?? order.total, credit, outcome: exchangeOutcomeOf(order) });

/** The cash of an order, whole DZD: what was collected once its parcel ended with cash, else what its courier asks for. */
export function cashToCollectOf(order: CashFacts): number {
  const collected = collectedCashOf(order);
  if (reachedBuyer(order) || collected > 0) return collected;
  return order.exchangeCredit === null ? order.total : settlementOf(order, order.exchangeCredit).collect;
}

/** An exchange's credit and what it comes to. */
export interface ExchangeMoney extends ExchangeSettlement {
  readonly credit: number;
}

/** An order's place among exchanges. */
export interface OrderExchange {
  /** The order it exchanges; null when it is no exchange itself. */
  readonly ofOrderId: string | null;
  /** The latest exchange of this order; null for none. */
  readonly siblingOrderId: string | null;
  /** Set on an exchange only. */
  readonly money: ExchangeMoney | null;
}

/** An order's exchange columns beside the facts of its cash. */
export interface ExchangeColumns extends CashFacts {
  readonly exchangeOfOrderId: string | null;
  readonly exchangeSiblingOrderId: string | null;
}

/** The place of `order` among exchanges; null for an order that is no exchange and has none. */
export function orderExchangeOf(order: ExchangeColumns): OrderExchange | null {
  const { exchangeOfOrderId: ofOrderId, exchangeSiblingOrderId: siblingOrderId, exchangeCredit: credit } = order;
  if (ofOrderId === null && siblingOrderId === null) return null;
  return {
    ofOrderId,
    siblingOrderId,
    money: credit === null ? null : { credit, ...settlementOf(order, credit) },
  };
}
