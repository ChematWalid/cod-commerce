import type { IntakeHoldReason, IntakeSignalFlag, PublicOrderAccepted, PublicQuote } from '@cod/shared';
import type { AddonIdentity, QuotedDiscount, QuotedLine } from './order-build';
import type { BuyerStoreScope } from './ports/buyer-history.port';
import type { AppliedOfferRecord } from './rows';

/*
 * The shapes of one intake (ADR 0004 "Intake verification", D3404, D3405, D3409): what the route hands the service,
 * what the token commits to once verified, and what the service answers.
 */

/** The signed store an intake runs for (D3401): never a body id. */
export type IntakeScope = BuyerStoreScope;

/**
 * Who sent a submit, as the internal signature covers it (D3444): the buyer address the storefront named, if any, and
 * the key id that signed the request. The intake keys its (store, IP) bucket by the address, or by the signer when the
 * storefront named none, so a client can never escape that bucket by rotating its device id.
 */
export interface IntakeClient {
  readonly ip: string | null;
  readonly signer: string;
}

/** What the request carried besides the draft: the signed client, the Turnstile token and the arrival time. */
export interface IntakeRequestSignals {
  readonly client: IntakeClient;
  readonly turnstileToken?: string;
  readonly receivedAt: Date;
}

/**
 * A spooled submit replayed after a Postgres outage (D3424): its token is checked at the instant it arrived, and the
 * screening it got at submit time stands in for the buckets and Turnstile, which are never asked again.
 */
export interface SpoolReplay {
  readonly receivedAt: Date;
  readonly screening: IntakeScreening;
}

/** One line the token signed (`l[]` or `a[]`) with the offers that priced it. */
export interface TokenLine extends QuotedLine {
  readonly offerIds: readonly string[];
}

/** A cart line `l[]`: its list price before line offers (a gift line also carries `giftOfferId`, D2504). */
export interface TokenCartLine extends TokenLine {
  readonly originalPrice: number;
}

/** An add-on line `a[]` (D2506): which add-on offer it came from and the cart variant it rides with. */
export interface TokenAddonLine extends TokenLine {
  readonly addon: AddonIdentity;
}

/**
 * What a token says of its delivery (`dr`, #358): `resolved` when the fee table priced the destination, `unresolved`
 * when it did not (`shipping` is 0), `unsigned` for a token signed before the claim existed.
 */
export type TokenDelivery = 'resolved' | 'unresolved' | 'unsigned';

/** What a verified quote token commits to (ADR 0004): every amount the order is built at, whole DZD. */
export interface VerifiedQuoteToken {
  readonly total: number;
  readonly shipping: number;
  readonly lines: readonly TokenCartLine[];
  readonly addons: readonly TokenAddonLine[];
  readonly discounts: readonly QuotedDiscount[];
  readonly applied: readonly AppliedOfferRecord[];
  /** The token read the buyer's history when it was priced (`bh` is 1, D3403). */
  readonly historyPriced: boolean;
  /** What the token says of its delivery (#358): only a `resolved` one has a priced `shipping`. */
  readonly delivery: TokenDelivery;
}

/** The verdict on a token: what it commits to, or a refusal whose reason the buyer never learns. */
export type TokenVerdict = { readonly ok: true; readonly token: VerifiedQuoteToken } | { readonly ok: false };

/** A buyer's history in one store as pricing reads it: the order count and the per-buyer uses of some offers. */
export interface BuyerSnapshot {
  readonly orderCount: number;
  readonly uses: ReadonlyMap<string, number>;
}

/** An earlier claim of a quote hash (D3409): a placed order, or a held intake with the 201 it answered. */
export type IntakeClaim =
  | {
      readonly kind: 'order';
      readonly id: string;
      readonly orderNumber: string | null;
      readonly deviceId: string | null;
      readonly createdAt: Date;
    }
  | {
      readonly kind: 'hold';
      readonly id: string;
      readonly deviceId: string;
      /** Why it is held: only a hold no spam reason weighs can be adopted by its clean duplicate (D4508). */
      readonly reasons: readonly IntakeHoldReason[];
      readonly createdAt: Date;
      readonly answer: PublicOrderAccepted;
    };

/** Bucket and Turnstile findings, gathered before the token is verified (D3404, D3410, D3413). */
export interface IntakeScreening {
  readonly holdReasons: readonly IntakeHoldReason[];
  readonly signals: readonly IntakeSignalFlag[];
}

/**
 * What an intake answers: a placed or held order (both a 201), a stale token with the quote to re-submit (409), a
 * token already spent (409 `QUOTE_USED`), a refusal by the spam gate (403) or a spooled submit (202).
 */
export type IntakeResult =
  | { readonly kind: 'accepted'; readonly answer: PublicOrderAccepted }
  | { readonly kind: 'held'; readonly answer: PublicOrderAccepted }
  | { readonly kind: 'mismatch'; readonly quote: PublicQuote }
  | { readonly kind: 'used' }
  | { readonly kind: 'refused' }
  | { readonly kind: 'spooled' };
