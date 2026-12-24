import { setTimeout as sleep } from 'node:timers/promises';
import type { PublicOrderDraft, QuoteRequestInput } from '@cod/shared';
import { acceptedAnswerOf } from '../domain/accepted-answer';
import { TWIN_CLAIM_POLL_MS, TWIN_CLAIM_WAIT_MS } from '../domain/constants';
import { isConnectionFault } from '../domain/connection-fault';
import type {
  IntakeClaim,
  IntakeRequestSignals,
  IntakeResult,
  IntakeScope,
  SpoolReplay,
  VerifiedQuoteToken,
} from '../domain/intake';
import type { CodOrderStore } from '../domain/ports/cod-order-store.port';
import type { InFlightMarkerPort, ReplayGuardPort } from '../domain/ports/intake-effects.port';
import type { IntakePricingPort } from '../domain/ports/intake-pricing.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { replaysClaim } from '../domain/replay';

/** What the claim lookups read through. */
export interface IntakeClaimsPorts {
  readonly pricing: IntakePricingPort;
  readonly orders: CodOrderStore;
  readonly replay: ReplayGuardPort;
  readonly inflight: InFlightMarkerPort;
}

/**
 * One submit as the intake's steps share it: the store, the draft, its hash and quote request, the request signals,
 * and the spool replay it is, if any (D3424).
 */
export interface Submit {
  readonly ctx: OperationContext;
  readonly scope: IntakeScope;
  readonly draft: PublicOrderDraft;
  readonly quoteHash: string;
  readonly request: QuoteRequestInput;
  readonly signals: IntakeRequestSignals;
  readonly replay?: SpoolReplay;
}

/** The answer to a token already claimed (D3409): the claim's own answer within the replay window, else `used`. */
export class IntakeClaims {
  constructor(private readonly ports: IntakeClaimsPorts) {}

  /**
   * The answer of an earlier claim of the token, or null when none claimed it (D3409). While Postgres cannot be read the
   * Valkey cache alone answers (D3424): the durable guard (quote lock, claim re-check, unique index) runs when the
   * submit is placed or replayed. A replay trusts the tables only (D3493): a cache-only `used` would let the replay
   * delete an entry that has neither an order nor a hold.
   */
  async earlier(submit: Submit): Promise<IntakeResult | null> {
    const cached = submit.replay === undefined ? await this.ports.replay.peek(submit.quoteHash) : null;
    const claim = await this.tableClaim(submit);
    if (claim !== null) return this.answer(submit, claim, null);
    // A cached claim the tables do not show was rolled back or is not yet visible: never place over it.
    return cached === null ? null : { kind: 'used' };
  }

  /**
   * The claim's answer for the same device within the window, else `used`. A placed order's 201 is rebuilt from the
   * token, which the claim verified when it was placed (checked again at that instant, without the database).
   */
  answer(submit: Submit, claim: IntakeClaim, token: VerifiedQuoteToken | null): IntakeResult {
    if (!replaysClaim(claim, submit.draft.deviceId, submit.signals.receivedAt)) return { kind: 'used' };
    if (claim.kind === 'hold') return { kind: 'held', answer: claim.answer };
    const verified = token ?? this.tokenAt(submit, claim.createdAt);
    if (verified === null) return { kind: 'used' };
    const answer = acceptedAnswerOf({ id: claim.id, track: claim.orderNumber, token: verified, draft: submit.draft });
    return { kind: 'accepted', answer };
  }

  /** Runs `work` with the submit counted in flight (#334, D4508), counted out however it ends; a replay is not counted. */
  async inFlight(submit: Submit, work: () => Promise<IntakeResult>): Promise<IntakeResult> {
    if (submit.replay !== undefined) return work();
    const { quoteHash, draft } = submit;
    await this.ports.inflight.enter(quoteHash, draft.deviceId);
    try {
      return await work();
    } finally {
      await this.ports.inflight.leave(quoteHash, draft.deviceId);
    }
  }

  /**
   * The claim of the submit's in-flight twin (#334, D4508), for a copy the screening would hold: waits up to
   * {@link TWIN_CLAIM_WAIT_MS} for it, so the copy answers its twin's order instead of a hold with no number. Null when
   * no twin is in flight or none claimed in time; a spool replay never waits. The wait watches the replay cache and
   * reads the claim tables once at its end, so many copies of one submit cost the database one read each (#574).
   */
  async twinClaim(submit: Submit): Promise<IntakeClaim | null> {
    const { quoteHash, draft } = submit;
    if (submit.replay !== undefined || !(await this.ports.inflight.twinInFlight(quoteHash, draft.deviceId)))
      return null;
    for (let waited = 0; waited < TWIN_CLAIM_WAIT_MS; waited += TWIN_CLAIM_POLL_MS) {
      await sleep(TWIN_CLAIM_POLL_MS);
      if ((await this.ports.replay.peek(quoteHash)) !== null) break;
    }
    return this.ports.orders.findClaim(submit.ctx, submit.scope, quoteHash);
  }

  private async tableClaim(submit: Submit): Promise<IntakeClaim | null> {
    try {
      return await this.ports.orders.findClaim(submit.ctx, submit.scope, submit.quoteHash);
    } catch (error: unknown) {
      if (!isConnectionFault(error)) throw error;
      return null;
    }
  }

  private tokenAt(submit: Submit, at: Date): VerifiedQuoteToken | null {
    const verdict = this.ports.pricing.verifySignature({
      scope: submit.scope,
      token: submit.draft.quoteToken,
      request: submit.request,
      at,
    });
    return verdict.ok ? verdict.token : null;
  }
}
