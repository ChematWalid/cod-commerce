import type { CodOrderState, SpamBlockReason } from '@cod/shared';

/** A buyer's orders counted business-wide, as order-intake's reader sums them (D4701). */
export interface BuyerCounts {
  readonly ordersCount: number;
  readonly inProgressCount: number;
  readonly deliveredCount: number;
  readonly returnedCount: number;
  readonly canceledCount: number;
  readonly spent: number;
  readonly firstOrderAt: Date;
  readonly lastOrderAt: Date;
  readonly lastReturnedAt: Date | null;
  readonly storeIds: readonly string[];
  readonly name: string;
  readonly wilayaCode: string;
  readonly communeOns: number;
}

/** One of a buyer's orders, as order-intake's reader answers it (D4701). */
export interface BuyerOrder {
  readonly id: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly status: CodOrderState;
  readonly createdAt: Date;
  readonly itemCount: number;
  readonly total: number;
  readonly collected?: number;
  readonly isPartlyAccepted?: true;
}

export interface PaidFoundParcel extends Pick<BuyerOrder, 'id' | 'storeId' | 'orderNumber'> {
  readonly collected: number;
}

/** Which of a buyer's orders to page: newest first, optionally only `states`. */
export interface BuyerOrderQuery {
  readonly offset: number;
  readonly limit: number;
  readonly states?: readonly CodOrderState[];
}

/** One page of a buyer's orders and how many match. */
export interface BuyerOrderPage {
  readonly items: readonly BuyerOrder[];
  readonly total: number;
}

/** An address a buyer used and on how many orders. */
export interface BuyerAddress {
  readonly wilayaCode: string;
  readonly communeOns: number;
  readonly deliveryType: string;
  readonly count: number;
}

/** A buyer's contact on their latest order in some stores, as order-intake's reader answers it. */
export interface BuyerContact {
  readonly phoneE164: string;
  readonly name: string;
  readonly wilayaCode: string;
  readonly communeOns: number;
}

/** A phone's ban as spam answers it. */
export interface PhoneStanding {
  readonly reason: SpamBlockReason;
  readonly since: Date;
}

/** The order columns of a customer row; the note and ban columns are never part of it. */
export interface CustomerCounterPatch {
  readonly ordersCount: number;
  readonly inProgressCount: number;
  readonly deliveredCount: number;
  readonly returnedCount: number;
  readonly canceledCount: number;
  readonly spent: number;
  readonly firstOrderAt: Date | null;
  readonly lastOrderAt: Date | null;
  readonly lastReturnedAt: Date | null;
  readonly storeIds: string[];
  /** Absent when the phone has no order left: the row keeps the contact it last had. */
  readonly name?: string;
  readonly wilayaCode?: string;
  readonly communeOns?: number;
}

/** The ban columns of a customer row. */
export interface CustomerStandingPatch {
  readonly isBanned: boolean;
  readonly banReason: SpamBlockReason | null;
  readonly bannedAt: Date | null;
}

const NO_ORDERS: CustomerCounterPatch = {
  ordersCount: 0,
  inProgressCount: 0,
  deliveredCount: 0,
  returnedCount: 0,
  canceledCount: 0,
  spent: 0,
  firstOrderAt: null,
  lastOrderAt: null,
  lastReturnedAt: null,
  storeIds: [],
};

/**
 * The counter columns for `counts`, recounted from the orders, never a delta (D4700), so a retried or late event
 * writes the same row. A phone without orders (its order's contact was edited to another number) counts zero.
 */
export function counterPatchOf(counts: BuyerCounts | null): CustomerCounterPatch {
  return counts === null ? NO_ORDERS : { ...counts, storeIds: [...counts.storeIds] };
}

/** The ban columns for the phone's current standing (D4706): state, never the event that triggered the read. */
export function standingPatchOf(standing: PhoneStanding | null): CustomerStandingPatch {
  return standing === null
    ? { isBanned: false, banReason: null, bannedAt: null }
    : { isBanned: true, banReason: standing.reason, bannedAt: standing.since };
}
