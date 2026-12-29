import type { IntakeHoldReason } from '../intake/signals';
import type { PublicOrderDraft } from '../intake/order-draft';
import type { StoreId } from '../tenancy/tenant-context';
import type { TenantScope } from '../tenancy/tenant-scope';
import type { DeviceOfUserAgent } from './user-agent';

/**
 * The spam engine's own hold reasons (D4504), a subset of `INTAKE_HOLD_REASONS`. Protection level Off turns these
 * off; the screening's rate-limit and Turnstile holds stay (D4514).
 */
export const SPAM_HOLD_REASONS = [
  'TEST_ORDER',
  'JUNK_PHONE',
  'DEVICE_VELOCITY',
  'PHONE_VELOCITY',
  'RULE',
] as const satisfies readonly IntakeHoldReason[];

/** One of {@link SPAM_HOLD_REASONS}. */
export type SpamHoldReason = (typeof SPAM_HOLD_REASONS)[number];

/** Why a submit is held, with the facts behind it, e.g. `JUNK_PHONE {distinctDigits: 1}` (data-model.md). */
export interface HoldReason {
  readonly code: IntakeHoldReason;
  readonly params?: Readonly<Record<string, number | string>>;
}

/**
 * The device a held submit came from (D4516): the client device id as key, what its user agent says and its 24 h
 * counts. No raw IP and no full user agent are kept.
 */
export interface HeldDevice extends DeviceOfUserAgent {
  readonly key: string;
  readonly submissions24h: number;
  readonly phones24h: number;
  readonly wilayas24h: number;
}

/** The business and store a submit is for. */
export interface SpamGateScope extends TenantScope {
  readonly storeId: StoreId;
}

/**
 * What the spam gate weighs for one verified submit: the store, the draft, the screening's hold reasons and when
 * intake received it.
 */
export interface SpamGateInput {
  readonly scope: SpamGateScope;
  readonly draft: PublicOrderDraft;
  readonly holdReasons: readonly IntakeHoldReason[];
  readonly receivedAt: Date;
}

/** A flag-as-suspicious rule matched: the order is placed and carries this risk (D4605). */
export interface AcceptRisk {
  readonly level: 'suspicious';
  readonly reasons: readonly HoldReason[];
}

/**
 * The gate's verdict: place the order; hold it for review (no order, no number) with its reasons and, when the spam
 * engine weighed it, the device; or refuse it (403 `order.refused`, nothing written, D3427).
 */
export type SpamGateVerdict =
  | { readonly verdict: 'accept'; readonly risk?: AcceptRisk }
  | { readonly verdict: 'hold'; readonly reasons: readonly HoldReason[]; readonly device: HeldDevice | null }
  | { readonly verdict: 'reject' };

/** A held submit as order-intake's `HoldReview` reads it (D4500); the phone is full, the spam api masks it. */
export interface HeldOrderRecord {
  readonly id: string;
  readonly storeId: StoreId;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly draft: Omit<PublicOrderDraft, 'turnstileToken' | 'userAgent'>;
  /** What the order would cost, in whole DZD: the signed total the hold's answer keeps. */
  readonly total: number;
  readonly reasons: readonly HoldReason[];
  readonly device: HeldDevice | null;
}

/**
 * Who reviews holds (D4510): the caller's business and the stores of it where the caller may; a hold of any other
 * business or store reads as unknown.
 */
export interface HoldReviewScope extends TenantScope {
  readonly storeIds: readonly StoreId[];
}

/** Which held submits a list or a bulk discard names: one device, one reason, a buyer search (all optional). */
export interface HeldOrderFilter {
  /** The device key ({@link HeldDevice.key}, the client device id) for the By-device view. */
  readonly deviceKey?: string;
  readonly reason?: IntakeHoldReason;
  /** Part of the buyer's name; with `searchPhones`, also digits of the buyer's phone. */
  readonly search?: string;
  /** True only for a caller who may see phones: a masked reviewer must not find a number by searching it. */
  readonly searchPhones?: boolean;
}

/** A page of held submits, newest first: at most `limit`, older than the hold `afterId`, as the filter names them. */
export interface HeldOrderListQuery extends HeldOrderFilter {
  readonly limit: number;
  readonly afterId?: string;
}

/** A device with held submits (By device): how many, and its newest hold. */
export interface HeldDeviceRecord {
  readonly deviceKey: string;
  readonly heldCount: number;
  readonly latest: HeldOrderRecord;
}

/** A page of devices, the one with the newest hold first, older than the hold `afterId`. */
export interface HeldDeviceListQuery {
  readonly limit: number;
  readonly afterId?: string;
}

/** How many submits a store holds now. */
export interface HeldStoreCount {
  readonly storeId: StoreId;
  readonly heldCount: number;
}

/**
 * Why a hold cannot be released now (D4507), for the UI to say: the store takes no orders, a line is gone or sold out,
 * a pack no longer holds what the buyer picked, the order holds more units or products in packs than one may, the delivery to the buyer's
 * commune is not priced, or the buyer ordered or an offer ran out meanwhile (try again).
 */
export const HOLD_UNAVAILABLE_REASONS = [
  'store_unavailable',
  'cart_unavailable',
  'pack_changed',
  'too_many_units',
  'too_many_products',
  'delivery_unavailable',
  'quote_changed',
] as const;

/** One of {@link HOLD_UNAVAILABLE_REASONS}. */
export type HoldUnavailableReason = (typeof HOLD_UNAVAILABLE_REASONS)[number];

/**
 * What releasing a hold did (D4507): placed it as a pending order; found no such hold in the caller's scope (404);
 * lost to a concurrent release or discard (409); or could not re-quote it, and the hold stays (409).
 */
export type HoldReleaseResult =
  | { readonly kind: 'released'; readonly codOrderId: string; readonly orderNumber: string }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'already_handled' }
  | { readonly kind: 'unavailable'; readonly reason: HoldUnavailableReason };
