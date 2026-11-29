import { type IntakeHoldReason, type PublicOrderDraft, type QuoteRequestInput, toPublicQuote } from '@cod/shared';
import { acceptedAnswerOf } from '../domain/accepted-answer';
import { STOREFRONT_INTAKE_CHANNEL } from '../domain/constants';
import { OrderBuildRefusedError } from '../domain/errors';
import type {
  BuyerSnapshot,
  IntakeClaim,
  IntakeRequestSignals,
  IntakeResult,
  IntakeScope,
  IntakeScreening,
  SpoolReplay,
  VerifiedQuoteToken,
} from '../domain/intake';
import { newIntakeHoldOf } from '../domain/intake-hold-record';
import { decideIntakePricing, quoteDrifted } from '../domain/intake-pricing';
import { intakeQuoteRequestOf, quoteHashOf } from '../domain/intake-request';
import type { CodOrderStore } from '../domain/ports/cod-order-store.port';
import type { MismatchMeter, ReplayGuardPort } from '../domain/ports/intake-effects.port';
import type { IntakeGuardsPort } from '../domain/ports/intake-guards.port';
import type { IntakePricingPort } from '../domain/ports/intake-pricing.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { replaysClaim } from '../domain/replay';
import type { SpamGate, SpamGateVerdict } from '../domain/spam-gate';
import {
  type HoldOutcome,
  type IntakeTransaction,
  type PlacementOutcome,
  snapshotOfferIds,
} from './intake-transaction';

/** What the intake service reads and writes through. */
export interface IntakeServicePorts {
  readonly pricing: IntakePricingPort;
  readonly orders: CodOrderStore;
  readonly guards: IntakeGuardsPort;
  readonly gate: SpamGate;
  readonly replay: ReplayGuardPort;
  readonly meter: MismatchMeter;
  readonly placement: IntakeTransaction;
}

/** One submit as the steps share it: the store, the draft, its hash and quote request, and the request signals. */
interface Submit {
  readonly ctx: OperationContext;
  readonly scope: IntakeScope;
  readonly draft: PublicOrderDraft;
  readonly quoteHash: string;
  readonly request: QuoteRequestInput;
  readonly signals: IntakeRequestSignals;
}

/** A submit whose token verified: what it commits to and the screening findings. */
interface VerifiedSubmit extends Submit {
  readonly token: VerifiedQuoteToken;
  readonly screening: IntakeScreening;
}

/** The claim reference the replay cache keeps for a placed order (D3409). */
const orderRef = (codOrderId: string): string => `order:${codOrderId}`;
/** The claim reference the replay cache keeps for a held intake (D3409). */
const holdRef = (holdId: string): string => `hold:${holdId}`;

/** Whether the gate already weighed the intake, so it is not asked twice. */
type Gating = 'gated' | 'ungated';

const REFUSED: IntakeResult = { kind: 'refused' };

/**
 * Order intake (ADR 0004 "Intake verification", D3404, D3405, D3409): a buyer's signed submit becomes one pending
 * order at the token's prices, or a 409 with the quote the buyer can order at, or the answer of the claim that
 * already spent the token. Before the transaction: replay check, client buckets and Turnstile (every submit counted,
 * before any engine work), token verification, the store bucket (D3442), pricing with and without the buyer's history.
 * Then one transaction.
 */
export class IntakeService {
  constructor(private readonly ports: IntakeServicePorts) {}

  /** The answer to `draft` in the signed store `scope`; `replay` is set when the spool replays a submit (D3424). */
  // eslint-disable-next-line max-params -- the plan's five-part contract: who, where, what, how it arrived, replay
  async accept(
    ctx: OperationContext,
    scope: IntakeScope,
    draft: PublicOrderDraft,
    signals: IntakeRequestSignals,
    replay?: SpoolReplay,
  ): Promise<IntakeResult> {
    const submit: Submit = {
      ctx,
      scope,
      draft,
      quoteHash: quoteHashOf(draft.quoteToken),
      request: intakeQuoteRequestOf(draft),
      signals,
    };
    const earlier = await this.earlierClaim(submit);
    if (earlier !== null) return earlier;
    const screening = await this.screen(submit);
    const verdict = await this.ports.pricing.verify(ctx, {
      scope,
      token: draft.quoteToken,
      request: submit.request,
      ...(replay === undefined ? {} : { at: replay.receivedAt }),
    });
    // A held submit gets no engine work, even with a refused token: the refusal re-quote would hand an over-bucket
    // caller unlimited evaluations and signed tokens past the quote limiter (D3439). With no token to hold it at, it
    // is refused (D3441).
    if (screening.holdReasons.length > 0) {
      return verdict.ok ? this.heldBeforePricing({ ...submit, token: verdict.token, screening }) : REFUSED;
    }
    if (!verdict.ok) return this.mismatch(submit, 'assume_new_buyer');
    return this.countedInStore({ ...submit, token: verdict.token, screening });
  }

  /**
   * The shared store bucket counts only a verified submit nothing else holds (D3442): a flood of forged tokens, or of
   * submits its own device or IP bucket already holds, can never drain it and hold every real buyer of the store.
   */
  private async countedInStore(submit: VerifiedSubmit): Promise<IntakeResult> {
    const overStore = await this.ports.guards.consumeStoreBucket(submit.scope);
    if (overStore.length === 0) return this.priceAndPlace(submit, 'ungated');
    return this.heldBeforePricing({ ...submit, screening: { ...submit.screening, holdReasons: overStore } });
  }

  /**
   * A submit the screening would hold (D3404, D3411): the gate weighs it before any pricing, so a hold is written at
   * the token's totals (P4.S5 re-prices on release). A gate that accepts it anyway lets it price and place as usual.
   */
  private async heldBeforePricing(submit: VerifiedSubmit): Promise<IntakeResult> {
    const verdict = await this.evaluateGate(submit);
    if (verdict.verdict === 'accept') return this.priceAndPlace(submit, 'gated');
    return this.gateAnswer(submit, verdict);
  }

  private evaluateGate({ scope, draft, screening }: VerifiedSubmit): Promise<SpamGateVerdict> {
    return this.ports.gate.evaluate({ scope, draft, holdReasons: screening.holdReasons, signals: screening.signals });
  }

  /** A gate that did not accept: refused with nothing written (D3427), or held with its reasons (D3411). */
  private gateAnswer(
    submit: VerifiedSubmit,
    verdict: Exclude<SpamGateVerdict, { verdict: 'accept' }>,
  ): Promise<IntakeResult> {
    return verdict.verdict === 'reject' ? Promise.resolve(REFUSED) : this.hold(submit, verdict.reasons);
  }

  /** Writes the hold, then caches its claim; a concurrent claim of the token answers instead (D3409). */
  private async hold(submit: VerifiedSubmit, reasons: readonly IntakeHoldReason[]): Promise<IntakeResult> {
    const { ctx, scope, quoteHash, token, draft, screening, signals } = submit;
    const hold = newIntakeHoldOf({
      scope,
      quoteHash,
      token,
      draft,
      reasons,
      signals: screening.signals,
      receivedAt: signals.receivedAt,
    });
    const outcome: HoldOutcome = await this.ports.placement.hold(ctx, scope, hold);
    if (outcome.kind === 'claimed') return this.claimAnswer(submit, outcome.claim, token);
    await this.ports.replay.remember(quoteHash, holdRef(outcome.holdId));
    return { kind: 'held', answer: { id: outcome.holdId, ...hold.answer } };
  }

  /** The answer of an earlier claim of the token, or null when none claimed it (D3409). */
  private async earlierClaim(submit: Submit): Promise<IntakeResult | null> {
    const cached = await this.ports.replay.peek(submit.quoteHash);
    const claim = await this.ports.orders.findClaim(submit.ctx, submit.scope, submit.quoteHash);
    if (claim !== null) return this.claimAnswer(submit, claim, null);
    // A cached claim the tables do not show was rolled back or is not yet visible: never place over it.
    return cached === null ? null : { kind: 'used' };
  }

  /**
   * The claim's answer for the same device within the window, else `used`. A placed order's 201 is rebuilt from the
   * token, which the claim verified when it was placed (checked again at that instant, without the database).
   */
  private claimAnswer(submit: Submit, claim: IntakeClaim, token: VerifiedQuoteToken | null): IntakeResult {
    if (!replaysClaim(claim, submit.draft.deviceId, submit.signals.receivedAt)) return { kind: 'used' };
    if (claim.kind === 'hold') return { kind: 'held', answer: claim.answer };
    const verified = token ?? this.tokenAt(submit, claim.createdAt);
    if (verified === null) return { kind: 'used' };
    const answer = acceptedAnswerOf({ id: claim.id, track: claim.orderNumber, token: verified, draft: submit.draft });
    return { kind: 'accepted', answer };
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

  /** The client buckets, then Turnstile: both before verification, so a tampered token is counted too (D3404). */
  private async screen({ scope, draft, signals }: Submit): Promise<IntakeScreening> {
    const overBuckets = await this.ports.guards.consumeClientBuckets(scope, draft.deviceId, signals.clientIp);
    const challenge = await this.ports.guards.challenge(scope, signals.turnstileToken);
    return { holdReasons: [...overBuckets, ...challenge.holdReasons], signals: challenge.signals };
  }

  /**
   * Prices with and without the buyer's history and decides (D3404), then asks the gate unless it already weighed the
   * submit, then places the order in one transaction.
   */
  private async priceAndPlace(submit: VerifiedSubmit, gating: Gating): Promise<IntakeResult> {
    const { ctx, scope, request, token } = submit;
    const phone = submit.draft.orderClient.phone;
    const pricedWith = await this.ports.orders.buyerSnapshot(ctx, scope, phone, snapshotOfferIds(token));
    const [history, newBuyer] = await Promise.all([
      this.ports.pricing.quote(ctx, scope, request, 'read'),
      this.ports.pricing.quote(ctx, scope, request, 'assume_new_buyer'),
    ]);
    if (decideIntakePricing(token, history, newBuyer) === 'mismatch')
      return { kind: 'mismatch', quote: toPublicQuote(history) };
    if (quoteDrifted(token, history)) this.ports.meter.increment();
    if (gating === 'ungated') {
      const verdict = await this.evaluateGate(submit);
      if (verdict.verdict !== 'accept') return this.gateAnswer(submit, verdict);
    }
    return this.place(submit, pricedWith);
  }

  private async place(submit: VerifiedSubmit, pricedWith: BuyerSnapshot): Promise<IntakeResult> {
    let outcome: PlacementOutcome;
    try {
      outcome = await this.ports.placement.place(submit.ctx, {
        scope: submit.scope,
        quoteHash: submit.quoteHash,
        token: submit.token,
        draft: submit.draft,
        channel: STOREFRONT_INTAKE_CHANNEL,
        signals: submit.screening.signals,
        pricedWith,
        receivedAt: submit.signals.receivedAt,
      });
    } catch (error: unknown) {
      // Sold out or a lost stock race: the fresh quote shows what is left. Any other refused step rethrows (logged 500).
      if (error instanceof OrderBuildRefusedError && error.stockShortfall) return this.mismatch(submit, 'read');
      throw error;
    }
    return this.placementAnswer(submit, outcome);
  }

  private async placementAnswer(submit: VerifiedSubmit, outcome: PlacementOutcome): Promise<IntakeResult> {
    if (outcome.kind === 'race_lost') return this.mismatch(submit, 'read');
    if (outcome.kind === 'claimed') return this.claimAnswer(submit, outcome.claim, submit.token);
    await this.ports.replay.remember(submit.quoteHash, orderRef(outcome.codOrderId));
    const answer = acceptedAnswerOf({
      id: outcome.codOrderId,
      track: outcome.orderNumber,
      token: submit.token,
      draft: submit.draft,
    });
    return { kind: 'accepted', answer };
  }

  /**
   * A 409 with a fresh quote of the same cart, as the public projection (D3313): priced as a new buyer after a token
   * refusal, since nothing about the buyer was checked yet, or with the buyer's history after a pricing refusal or a
   * lost race, so re-submitting it converges (D3404).
   */
  private async mismatch(submit: Submit, mode: 'read' | 'assume_new_buyer'): Promise<IntakeResult> {
    const quote = await this.ports.pricing.quote(submit.ctx, submit.scope, submit.request, mode);
    return { kind: 'mismatch', quote: toPublicQuote(quote) };
  }
}
