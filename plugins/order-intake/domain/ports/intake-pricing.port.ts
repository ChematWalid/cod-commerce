import type { Quote, QuoteRequestInput } from '@cod/shared';
import type { IntakeScope, TokenVerdict } from '../intake';
import type { OperationContext } from './operation-context.port';

/**
 * How a fresh quote reads the buyer: with the phone's history (`read`, signed `bh:1`) or as a new buyer (D3404).
 * `release_hold` reads it too, and takes what is in a pack as its buyer sent it, whatever the pack holds today (D6716).
 */
export type IntakePricingMode = 'read' | 'assume_new_buyer' | 'release_hold';

/** A token to check against the cart it claims to sign, in the signed store, at `at` when not now (D3424). */
export interface TokenCheck {
  readonly scope: IntakeScope;
  readonly token: string;
  readonly request: QuoteRequestInput;
  readonly at?: Date;
}

/**
 * The offers engine as intake uses it (ADR 0004). The adapter translates the engine's errors: a request the quote
 * schema refuses throws `IntakeDraftInvalidError`, a store without an active channel `IntakeStoreUnavailableError`.
 */
export interface IntakePricingPort {
  /** The verdict on the token, after checking `ctx` is on the store's own channel. */
  verify(ctx: OperationContext, check: TokenCheck): Promise<TokenVerdict>;

  /** The signer's verdict alone: no channel check and no database read (a replay or the spool's pre-check). */
  verifySignature(check: TokenCheck): TokenVerdict;

  /** A fresh, signed quote of `request` in the store, reading the buyer's history or not. */
  quote(ctx: OperationContext, scope: IntakeScope, request: QuoteRequestInput, mode: IntakePricingMode): Promise<Quote>;
}
