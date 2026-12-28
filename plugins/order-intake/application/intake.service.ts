import { type AcceptRisk, type PublicOrderDraft, type SpamGateVerdict, toPublicQuote } from '@cod/shared';
import { acceptedAnswerOf } from '../domain/accepted-answer';
import { isConnectionFault } from '../domain/connection-fault';
import { STOREFRONT_INTAKE_CHANNEL } from '../domain/constants';
import { IntakeDegradedError, OrderBuildRefusedError } from '../domain/errors';
import type {
  BuyerSnapshot,
  IntakeRequestSignals,
  IntakeResult,
  IntakeScope,
  IntakeScreening,
  SpoolReplay,
  VerifiedQuoteToken,
} from '../domain/intake';
import { newIntakeHoldOf } from '../domain/intake-hold-record';
import { decideIntakePricing, holdableToken, quoteDrifted } from '../domain/intake-pricing';
import { intakeQuoteRequestOf, quoteHashOf } from '../domain/intake-request';
import type { CodOrderStore } from '../domain/ports/cod-order-store.port';
import type { InFlightMarkerPort, MismatchMeter, ReplayGuardPort } from '../domain/ports/intake-effects.port';
import type { IntakeGuardsPort } from '../domain/ports/intake-guards.port';
import type { IntakePricingPort } from '../domain/ports/intake-pricing.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { holdClaimRef, orderClaimRef } from '../domain/replay';
import type { SpamGate } from '../domain/spam-gate';
import { IntakeClaims, type Submit } from './intake-claims';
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
  readonly placement: Pick<IntakeTransaction, 'place' | 'hold'>;
  readonly inflight: InFlightMarkerPort;
}

/** A submit whose token verified: what it commits to and the screening findings. */
interface VerifiedSubmit extends Submit {
  readonly token: VerifiedQuoteToken;
  readonly screening: IntakeScreening;
  /** Set once priced: the honoured token's recompute differs from its total (D3418). */
  readonly drifted?: boolean;
  /** The suspicious flag of the gate that accepted it (D4605), recorded on the order. */
  readonly risk?: AcceptRisk | undefined;
}

/** What a degraded submit carries to the spool: the screening in effect and whether the store bucket counted it. */
interface DegradedState {
  readonly screening: IntakeScreening;
  readonly storeCounted: boolean;
}

/** A gate verdict that holds: its reasons and the device it weighed. */
type HoldVerdict = Extract<SpamGateVerdict, { verdict: 'hold' }>;

/** Whether the gate already weighed the intake, so it is not asked twice. */
type Gating = 'gated' | 'ungated';

const REFUSED: IntakeResult = { kind: 'refused' };

/**
 * Order intake (ADR 0004 "Intake verification", D3404, D3405, D3409): a buyer's signed submit becomes one pending
 * order at the token's prices, or a 409 with the quote the buyer can order at, or the answer of the claim that
 * already spent the token. Before the transaction: replay check, client buckets and Turnstile (every submit counted,
 * before any engine work), token verification, the store bucket (D3442), pricing with and without the buyer's history.
 * Then one transaction. A step that finds Postgres unreachable throws {@link IntakeDegradedError} with the screening,
 * for the spool to keep the submit (D3424).
 */
export class IntakeService {
  private readonly claims: IntakeClaims;

  constructor(private readonly ports: IntakeServicePorts) {
    this.claims = new IntakeClaims(ports);
  }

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
      ...(replay === undefined ? {} : { replay }),
    };
    const earlier = await this.claims.earlier(submit);
    if (earlier !== null) return earlier;
    return this.claims.inFlight(submit, async () => {
      const screening = replay?.screening ?? (await this.screen(submit));
      return this.degradable({ screening, storeCounted: false }, () => this.screened(submit, screening));
    });
  }

  /**
   * Runs `work`; a connection fault becomes {@link IntakeDegradedError} carrying the screening in effect when it struck
   * and whether the store bucket already counted the submit, so the spool keeps exactly what a hold would have kept.
   */
  private async degradable(state: DegradedState, work: () => Promise<IntakeResult>): Promise<IntakeResult> {
    try {
      return await work();
    } catch (error: unknown) {
      if (error instanceof IntakeDegradedError || !isConnectionFault(error)) throw error;
      throw new IntakeDegradedError(state.screening, { cause: error, storeCounted: state.storeCounted });
    }
  }

  /** A screened submit: verified (at its arrival on a replay), then held, refused, or priced and placed. */
  private async screened(submit: Submit, screening: IntakeScreening): Promise<IntakeResult> {
    const { ctx, scope, draft, replay } = submit;
    const verdict = await this.ports.pricing.verify(ctx, {
      scope,
      token: draft.quoteToken,
      request: submit.request,
      ...(replay === undefined ? {} : { at: replay.receivedAt }),
    });
    // A held submit gets no engine work, even with a refused token: a refusal re-quote would hand an over-bucket
    // caller signed tokens past the quote limiter (D3439); with no token to hold it at, it is refused (D3441).
    if (screening.holdReasons.length > 0)
      return verdict.ok ? this.heldBeforePricing({ ...submit, token: verdict.token, screening }) : REFUSED;
    if (!verdict.ok) return this.mismatch(submit, 'assume_new_buyer');
    return this.countedInStore({ ...submit, token: verdict.token, screening });
  }

  /**
   * The shared store bucket counts only a verified submit nothing else holds (D3442): a flood of forged tokens, or of
   * submits its own device or IP bucket already holds, can never drain it and hold every real buyer of the store. A
   * replay is not counted: its submit arrived during the outage, and a drained spool must not hold the store's buyers.
   */
  private async countedInStore(submit: VerifiedSubmit): Promise<IntakeResult> {
    if (submit.replay !== undefined) return this.priceAndPlace(submit, 'ungated');
    const overStore = await this.ports.guards.consumeStoreBucket(submit.scope);
    const screening = { ...submit.screening, holdReasons: [...submit.screening.holdReasons, ...overStore] };
    return this.degradable({ screening, storeCounted: true }, () =>
      overStore.length === 0 ? this.priceAndPlace(submit, 'ungated') : this.heldBeforePricing({ ...submit, screening }),
    );
  }

  /**
   * A submit the screening would hold (D3404, D3411): the gate weighs it before any pricing, so a hold is written at
   * the token's totals (P4.S5 re-prices on release). A gate that accepts it anyway lets it price and place as usual.
   * A token whose delivery was unresolved is refused first: its totals carry no delivery price (#358).
   */
  private async heldBeforePricing(submit: VerifiedSubmit): Promise<IntakeResult> {
    if (!holdableToken(submit.token)) return REFUSED;
    const verdict = await this.evaluateGate(submit);
    if (verdict.verdict === 'accept') return this.priceAndPlace({ ...submit, risk: verdict.risk }, 'gated');
    return this.gateAnswer(submit, verdict);
  }

  /** The gate on the submit, with the buyer address the storefront signed and the arrival (D4501). */
  private evaluateGate({ ctx, scope, draft, screening, signals }: VerifiedSubmit): Promise<SpamGateVerdict> {
    return this.ports.gate.evaluate(ctx, {
      scope,
      draft,
      holdReasons: screening.holdReasons,
      receivedAt: signals.receivedAt,
    });
  }

  /** A gate that did not accept: refused with nothing written (D3427), or held with its reasons (D3411). */
  private gateAnswer(
    submit: VerifiedSubmit,
    verdict: Exclude<SpamGateVerdict, { verdict: 'accept' }>,
  ): Promise<IntakeResult> {
    return verdict.verdict === 'reject' ? Promise.resolve(REFUSED) : this.hold(submit, verdict);
  }

  /**
   * Writes the hold, then caches its claim; a concurrent claim of the token answers instead (D3409), and so does the
   * claim of a twin copy in flight, so a double tap never answers "received" without the number its twin got (#334).
   */
  private async hold(submit: VerifiedSubmit, { reasons, device }: HoldVerdict): Promise<IntakeResult> {
    const { ctx, scope, quoteHash, token, draft, screening, signals } = submit;
    const twin = await this.claims.twinClaim(submit);
    if (twin !== null) return this.claims.answer(submit, twin, token);
    const hold = newIntakeHoldOf({
      scope,
      quoteHash,
      token,
      draft,
      reasons,
      device,
      signals: screening.signals,
      receivedAt: signals.receivedAt,
    });
    const outcome: HoldOutcome = await this.ports.placement.hold(ctx, scope, hold);
    if (outcome.kind === 'claimed') return this.claims.answer(submit, outcome.claim, token);
    this.countDrift(submit);
    await this.ports.replay.remember(quoteHash, holdClaimRef(outcome.holdId));
    return { kind: 'held', answer: { id: outcome.holdId, ...hold.answer } };
  }

  /** The client buckets, then Turnstile: both before verification, so a tampered token is counted too (D3404). */
  private async screen({ scope, draft, signals }: Submit): Promise<IntakeScreening> {
    const overBuckets = await this.ports.guards.consumeClientBuckets(scope, draft.deviceId, signals.client);
    const challenge = await this.ports.guards.challenge(scope, signals.turnstileToken);
    return { holdReasons: [...overBuckets, ...challenge.holdReasons], signals: challenge.signals };
  }

  /**
   * Prices with and without the buyer's history and decides (D3404), then asks the gate unless it already weighed the
   * submit, then places the order in one transaction. A twin's order answers first: it may hold the last unit.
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
      return (await this.claims.earlier(submit)) ?? { kind: 'mismatch', quote: toPublicQuote(history) };
    // Counted when this submit commits its own order or hold, never when priced: a submit spooled after pricing and
    // priced again at replay, or one a concurrent intake placed, counts once (D3493).
    return this.gatedPlacement({ ...submit, drifted: quoteDrifted(token, history) }, gating, pricedWith);
  }

  /** The gate, unless it already weighed the submit, then the placement. */
  private async gatedPlacement(
    submit: VerifiedSubmit,
    gating: Gating,
    pricedWith: BuyerSnapshot,
  ): Promise<IntakeResult> {
    if (gating === 'gated') return this.place(submit, pricedWith);
    const verdict = await this.evaluateGate(submit);
    if (verdict.verdict !== 'accept') return this.gateAnswer(submit, verdict);
    return this.place({ ...submit, risk: verdict.risk }, pricedWith);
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
        risk: submit.risk,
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
    if (outcome.kind === 'claimed') return this.claims.answer(submit, outcome.claim, submit.token);
    this.countDrift(submit);
    await this.ports.replay.remember(submit.quoteHash, orderClaimRef(outcome.codOrderId));
    const answer = acceptedAnswerOf({
      id: outcome.codOrderId,
      track: outcome.orderNumber,
      token: submit.token,
      draft: submit.draft,
    });
    return { kind: 'accepted', answer };
  }

  /** Counts an honoured token whose recompute differed, once its own order or hold committed (D3418, D3493). */
  private countDrift(submit: VerifiedSubmit): void {
    if (submit.drifted === true) this.ports.meter.increment();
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
