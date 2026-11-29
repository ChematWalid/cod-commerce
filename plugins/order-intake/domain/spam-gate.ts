import type { IntakeHoldReason, IntakeSignalFlag, PublicOrderDraft } from '@cod/shared';
import type { IntakeScope } from './intake';

/** What the spam gate weighs (D3411): the signed store, the draft and the screening's hold reasons and signals. */
export interface IntakeForGate {
  readonly scope: IntakeScope;
  readonly draft: PublicOrderDraft;
  readonly holdReasons: readonly IntakeHoldReason[];
  readonly signals: readonly IntakeSignalFlag[];
}

/**
 * The gate's verdict: place the order, hold it for the spam review (no order, no number, no outbox row), or refuse it
 * outright (403 `order.refused`, nothing written, D3427).
 */
export type SpamGateVerdict =
  | { readonly verdict: 'accept' }
  | { readonly verdict: 'hold'; readonly reasons: readonly IntakeHoldReason[] }
  | { readonly verdict: 'reject' };

/** Decides what becomes of a verified intake before anything is written (D3411); P4.S5 provides the real rules. */
export interface SpamGate {
  evaluate(intake: IntakeForGate): Promise<SpamGateVerdict>;
}

/** Injection token of the {@link SpamGate} the intake asks. */
export const SPAM_GATE: unique symbol = Symbol('SpamGate');

/**
 * The P3 gate (D3411): it holds whenever the screening produced a hold reason (a bucket over its limit, a failed
 * Turnstile) and accepts otherwise. Signals alone never hold; P4.S5 weighs them per protection level (D3413).
 */
export class DefaultSpamGate implements SpamGate {
  evaluate({ holdReasons }: IntakeForGate): Promise<SpamGateVerdict> {
    if (holdReasons.length === 0) return Promise.resolve({ verdict: 'accept' });
    return Promise.resolve({ verdict: 'hold', reasons: [...holdReasons] });
  }
}
