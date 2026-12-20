import type { SpamGateInput, SpamGateVerdict } from '@cod/shared';
import type { OperationContext } from './ports/operation-context.port';

/**
 * Decides what becomes of a verified intake before anything is written (D3411): accept, hold with its reasons, or
 * refuse (403 `order.refused`, nothing written, D3427). The shapes are shared (`@cod/shared` spam gate) so the spam
 * plugin's evaluator speaks them without reaching intake internals (D4501).
 */
export interface SpamGate {
  /** The verdict on `input`; `ctx` is the intake's context, never inside its transaction. */
  evaluate(ctx: OperationContext, input: SpamGateInput): Promise<SpamGateVerdict>;
}

/** Injection token of the {@link SpamGate} the intake asks. */
export const SPAM_GATE: unique symbol = Symbol('SpamGate');

/**
 * The P3 gate (D3411): it holds whenever the screening produced a hold reason (a bucket over its limit, a failed
 * Turnstile) and accepts otherwise. Signals alone never hold. The registry falls back to it while no spam evaluator
 * registered (D4501).
 */
export class DefaultSpamGate implements SpamGate {
  evaluate(_ctx: OperationContext, { holdReasons }: SpamGateInput): Promise<SpamGateVerdict> {
    if (holdReasons.length === 0) return Promise.resolve({ verdict: 'accept' });
    return Promise.resolve({ verdict: 'hold', reasons: holdReasons.map((code) => ({ code })), device: null });
  }
}
