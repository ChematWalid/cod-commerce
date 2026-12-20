import { DomainError } from '@cod/shared';
import type { CodOrderCursor } from './cod-order-list';
import { ORDER_INTAKE_ERROR_CODES } from './constants';

/*
 * Abandoned checkouts (D3422): a COD form whose name, phone, wilaya and commune are valid but which was not submitted.
 * One row per (business, store, device, phone E.164), upserted on every send and marked `converted` by the intake
 * transaction that places the buyer's order. Items only: the client's totals are never stored (ADR 0017).
 */

/**
 * The states of an abandoned checkout row; `converted` is final (a re-send never reopens it). `on_hold` is a buyer
 * whose submit the spam review holds (#342, D4509): off the abandoned list, converted on release, `abandoned` again
 * on discard.
 */
export const ABANDONED_STATUSES = ['abandoned', 'on_hold', 'converted'] as const;

/** One of the {@link ABANDONED_STATUSES}. */
export type AbandonedStatus = (typeof ABANDONED_STATUSES)[number];

/** The status of a row the storefront wrote and no order has converted yet. */
export const ABANDONED_STATUS = 'abandoned' as const satisfies AbandonedStatus;

/** The status of a row whose buyer's submit is held for the spam review (#342). */
export const ON_HOLD_STATUS = 'on_hold' as const satisfies AbandonedStatus;

/** The status of a row whose buyer placed an order from the same device and phone. */
export const CONVERTED_STATUS = 'converted' as const satisfies AbandonedStatus;

/** One line of the form's cart: what the buyer was about to order, never a price. */
export interface AbandonedItem {
  readonly variantId: string;
  readonly quantity: number;
}

/** What one send captures of the form, as the row stores it. */
export interface AbandonedCapture {
  readonly deviceId: string;
  readonly phoneE164: string;
  readonly customerName: string;
  readonly wilayaCode: string;
  readonly communeOns: number;
  readonly address: string | null;
  readonly stopdesk: boolean;
  readonly items: readonly AbandonedItem[];
  readonly fbp: string | null;
}

/**
 * The buyer an intake placed an order for: the device and phone that key the row, the `cod_order` row the intake
 * wrote and the instant the submit arrived. A row it inserts holds nothing more (D3471): `cod_order` keeps the rest.
 */
export interface AbandonedConversion {
  readonly deviceId: string;
  readonly phoneE164: string;
  readonly codOrderId: string;
  readonly at: Date;
}

/** The buyer a row is keyed by in its store: the device and the phone (E.164). */
export type AbandonedBuyer = Pick<AbandonedCapture, 'deviceId' | 'phoneE164'>;

/** A row of the merchant list (D3419): the buyer's form as last sent; never the device or the ad cookie. */
export interface AbandonedListItem {
  readonly id: string;
  readonly storeId: string;
  readonly status: AbandonedStatus;
  readonly phoneE164: string;
  readonly customerName: string;
  readonly wilayaCode: string;
  readonly communeOns: number;
  readonly address: string | null;
  readonly stopdesk: boolean;
  readonly items: readonly AbandonedItem[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** A list row and its keyset position (the `codOrders` cursor form, D3445). */
export interface AbandonedListEntry {
  readonly item: AbandonedListItem;
  readonly cursor: CodOrderCursor;
}

/** A validated page request: the `abandoned` rows of `storeIds`, newest first, after a position. */
export interface AbandonedListQuery {
  readonly businessId: string;
  /** The stores whose rows may appear; it names at least one. */
  readonly storeIds: readonly string[];
  readonly after?: CodOrderCursor;
  readonly limit: number;
}

/** A body the shared abandoned contract refuses; answers `400` with only the code. */
export class AbandonedBodyInvalidError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.ABANDONED_BODY_INVALID;
  constructor() {
    super('The abandoned checkout body is invalid');
  }
}
