import type { IntakeHoldReason, IntakeSignalFlag } from '../intake/signals';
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
 * What the spam gate weighs for one verified submit: the store, the draft, the screening's hold reasons and signals,
 * the buyer IP the storefront signed (`null` when none) and when intake received it.
 */
export interface SpamGateInput {
  readonly scope: SpamGateScope;
  readonly draft: PublicOrderDraft;
  readonly holdReasons: readonly IntakeHoldReason[];
  readonly signals: readonly IntakeSignalFlag[];
  readonly clientIp: string | null;
  readonly receivedAt: Date;
}

/**
 * The gate's verdict: place the order; hold it for review (no order, no number) with its reasons and, when the spam
 * engine weighed it, the device; or refuse it (403 `order.refused`, nothing written, D3427).
 */
export type SpamGateVerdict =
  | { readonly verdict: 'accept' }
  | { readonly verdict: 'hold'; readonly reasons: readonly HoldReason[]; readonly device: HeldDevice | null }
  | { readonly verdict: 'reject' };

/** A held submit as order-intake's `HoldReview` reads it (D4500); the phone is full, the spam api masks it. */
export interface HeldOrderRecord {
  readonly id: string;
  readonly storeId: StoreId;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly draft: Omit<PublicOrderDraft, 'turnstileToken' | 'userAgent'>;
  readonly reasons: readonly HoldReason[];
  readonly device: HeldDevice | null;
}

/** What releasing a hold did (D4507): placed it, found it gone (released or discarded already), or could not re-quote. */
export type HoldReleaseResult =
  | { readonly kind: 'released'; readonly orderId: string; readonly orderNumber: string }
  | { readonly kind: 'gone' }
  | { readonly kind: 'unavailable' };
