import {
  CARRIER_LIMITS,
  type CarrierAdapter,
  carrierIdSchema,
  type ParcelOutcome,
  type ParcelRef,
  type ParcelRejection,
  type TenantScope,
} from '@cod/shared';
import { ACCOUNT_CHANGED_DELAY_SECONDS, MAX_CARRIER_CALLS, MS_PER_SECOND, OUTDATED_DETAIL } from '../domain/constants';
import { type ExchangeCarrier, exchangedParcelOf } from '../domain/exchanged-parcel';
import { loginStampOf } from '../domain/login-stamp';
import type { ParcelRecord } from '../domain/parcel';
import { hashOf, parcelInputOf } from '../domain/parcel-input';
import type { CarrierAccountRecord } from '../domain/ports/account-store.port';
import type { DispatchOrderFacts, DispatchOrders, ParcelProducts } from '../domain/ports/dispatch-orders.port';
import type { AcceptedParcel, DispatchSignals, OrderParcels, ParcelStore } from '../domain/ports/dispatch-job.port';
import { waitOf } from '../domain/retry-after';
import { canAskAgain } from '../domain/unanswered';
import type { CarrierAdapterRegistry } from './adapter-registry';
import { type CarrierCallFailure, type CarrierCallResult, type CarrierCalls, type CarrierWork } from './carrier-calls';
import { OwnStepError, ownStep } from './own-step';
import type { ParcelClaim, ParcelFailure } from './parcel-settlement';

/** What handing one parcel to its carrier came to. */
export type Handover =
  /** The carrier has it, and its tracking number is saved. */
  | { readonly kind: 'accepted' }
  | ({ readonly kind: 'failed' } & ParcelFailure)
  /** The carrier made nothing now, or may still be making it; ask again in a while. */
  | { readonly kind: 'later'; readonly why: string; readonly delaySeconds: number; readonly callStartedAt: Date | null }
  /** It may have been made, or our own database failed; the queue's next attempt finds out. */
  | { readonly kind: 'again'; readonly why: string };

/** What {@link CarrierHandover} works with. */
export interface HandoverPorts {
  readonly calls: Pick<CarrierCalls, 'call'>;
  readonly adapters: Pick<CarrierAdapterRegistry, 'find'>;
  readonly orders: Pick<DispatchOrders, 'findForDispatch'>;
  readonly products: ParcelProducts;
  readonly parcels: Pick<ParcelStore, 'find' | 'updateHeld' | 'accept'> & Pick<OrderParcels, 'ofOrders'>;
  readonly signals: Pick<DispatchSignals, 'answerUnsaved'>;
  readonly now: () => Date;
}

/** The parcel as it is about to be sent. */
interface Sending {
  readonly scope: TenantScope;
  readonly claim: ParcelClaim;
  readonly input: ReturnType<typeof parcelInputOf>;
  readonly hash: string;
}

/** What the carrier said, and which version of the order it said it of. */
interface Answer {
  readonly outcome: ParcelOutcome | undefined;
  readonly hash: string | null;
  /** False while an earlier create may still make a parcel: a refusal of this one says nothing of that. */
  readonly isAlone: boolean;
}

/** The carrier has none, but its last create began too recently for that to prove anything. */
interface TooEarly {
  readonly waitSeconds: number;
}

type PlainFailure = Exclude<CarrierCallFailure['kind'], 'rate_limited' | 'bucket_empty' | 'account_changed'>;

/** The reason of each failure after which the carrier was not asked, or did nothing. */
const REASON_OF: Readonly<Record<Exclude<PlainFailure, 'unavailable' | 'no_answer'>, ParcelFailure['reason']>> = {
  auth: 'carrierAuthFailed',
  credentials_unreadable: 'carrierAuthFailed',
  breaker_open: 'carrierUnavailable',
  account_missing: 'carrierUnavailable',
  business_suspended: 'businessSuspended',
};

/** One line within the shared limit; the carrier's words may quote the buyer, so they are stored and never logged. */
const detailOf = (text: string | null): string | null =>
  text?.replaceAll(/[\p{Cc}\p{Cs}]+/gu, ' ').slice(0, CARRIER_LIMITS.detailMax) ?? null;

type Accepted = Extract<ParcelOutcome, { kind: 'accepted' }>;

/** What we keep of a yes, or null when it names no parcel we could follow. */
function acceptedOf({ trackingNumber, carrierParcelId, awaitingValidation }: Accepted): AcceptedParcel | null {
  const number = carrierIdSchema.safeParse(trackingNumber);
  if (!number.success) return null;
  return {
    trackingNumber: number.data,
    carrierParcelId: carrierIdSchema.safeParse(carrierParcelId).data ?? null,
    trackingStatus: awaitingValidation ? 'awaiting-validation' : 'to-desk',
  };
}

/** The job lost its parcel, so the call must not start. */
class ParcelNotHeldError extends Error {
  override readonly name = 'ParcelNotHeldError';
}

/** The login was saved after the account was read; the next attempt reads it again and ends the parcel. */
class LoginChangedError extends Error {
  override readonly name = 'LoginChangedError';
}

/** Hands one claimed parcel to its carrier, outside any transaction, and never makes a second real one (B1). */
export class CarrierHandover {
  constructor(private readonly ports: HandoverPorts) {}

  async run(scope: TenantScope, claim: ParcelClaim, account: CarrierAccountRecord | null): Promise<Handover> {
    const { parcel } = claim;
    const { storeId, codOrderId, reference, callStartedAt } = parcel;
    const [order] = await this.ports.orders.findForDispatch(scope, [storeId], [codOrderId]);
    if (account === null) return { kind: 'failed', reason: 'noCarrier', detail: null, callStartedAt };
    if (order === undefined) return { kind: 'failed', reason: 'notFound', detail: null, callStartedAt };
    const adapter = this.ports.adapters.find(account.system);
    // Read again here: the order may have been exchanged anew, or its account changed, since the dispatch was asked.
    const exchangeOf = await this.exchangeOf(scope, order, { accountId: account.id, adapter });
    if (exchangeOf === null && order.exchange !== null) {
      return { kind: 'failed', reason: 'exchangeUnavailable', detail: null, callStartedAt };
    }
    const products = await this.productsOf(scope, order);
    const input = parcelInputOf({ reference, order, account, products, exchangeOf });
    const hash = hashOf(input);
    const hopeless = hopelessRetryOf(parcel, adapter, { hash, account });
    if (hopeless !== null) return hopeless;
    const sending = { scope, claim, input, hash };
    return this.verdictOf(sending, adapter, await this.ports.calls.call(scope, account.id, this.workOf(sending)));
  }

  private productsOf(scope: TenantScope, { storeId, items }: DispatchOrderFacts): ReturnType<ParcelProducts['of']> {
    const ids = items.flatMap(({ productId }) => (productId === null ? [] : [productId]));
    return this.ports.products.of(scope, storeId, ids);
  }

  private async exchangeOf(
    scope: TenantScope,
    { exchange }: DispatchOrderFacts,
    carrier: ExchangeCarrier,
  ): Promise<ParcelRef | null> {
    if (exchange === null) return null;
    return exchangedParcelOf(exchange, await this.ports.parcels.ofOrders(scope, [exchange.originalId]), carrier);
  }

  /**
   * The mark of a create is committed before the adapter is asked, so a parcel that may be at the carrier always says so
   * (B1). Asking for an earlier one leaves that mark alone: the grace runs from the create.
   */
  private workOf({ scope, claim, input, hash }: Sending): CarrierWork<Answer | TooEarly> {
    const { reference, attempts, callStartedAt, inputHash, loginStamp } = claim.parcel;
    const counted = { attempts: attempts + 1 };
    return async (adapter, account, call) => {
      const sent = { inputHash: hash, openingAllowed: input.openingAllowed, loginStamp: loginStampOf(account) };
      if (callStartedAt !== null && loginStamp !== sent.loginStamp) throw new OwnStepError(new LoginChangedError());
      const sinceSeconds = secondsBetween(callStartedAt, this.ports.now());
      if (callStartedAt !== null && adapter.findParcel !== undefined) {
        await this.mark(scope, claim, counted);
        // The time may have run out while we saved; a call the caller gave up on must not start.
        call.signal.throwIfAborted();
        const outcome = await adapter.findParcel(account, reference, call);
        if (outcome !== null)
          return { outcome: outcome.reference === reference ? outcome : undefined, hash: inputHash, isAlone: true };
        const waitSeconds = graceOf(adapter, inputHash === hash) - sinceSeconds;
        if (waitSeconds > 0) return { waitSeconds };
      }
      await this.mark(scope, claim, { callStartedAt: this.ports.now(), ...counted, ...sent });
      call.signal.throwIfAborted();
      const outcomes = await adapter.createParcels(account, [input], call);
      const isAlone = sinceSeconds >= fullGraceOf(adapter);
      return { outcome: outcomes.find((candidate) => candidate.reference === reference), hash, isAlone };
    };
  }

  /** Saves `patch` while this job holds the parcel; a failure is ours, never the carrier's. */
  private async mark(
    scope: TenantScope,
    { parcel, lease }: ParcelClaim,
    patch: Parameters<ParcelStore['updateHeld']>[3],
  ): Promise<void> {
    const held = await ownStep(this.ports.parcels.updateHeld(scope, parcel.id, lease, patch));
    if (!held) throw new OwnStepError(new ParcelNotHeldError());
  }

  private async verdictOf(
    sending: Sending,
    adapter: CarrierAdapter | undefined,
    result: CarrierCallResult<Answer | TooEarly>,
  ): Promise<Handover> {
    if (!result.ok) return this.failureOf(sending, adapter, result.failure);
    const { parcel } = sending.claim;
    if ('waitSeconds' in result.value) return tooEarly(parcel, result.value.waitSeconds);
    const { outcome, hash } = result.value;
    if (outcome?.kind === 'rejected') {
      return refusedAs(outcome, result.value, parcel);
    }
    const accepted = outcome === undefined ? null : acceptedOf(outcome);
    if (accepted === null) return this.maybeMade(sending, adapter, 'answer_unusable');
    if (hash !== sending.hash) return noAnswer(parcel.callStartedAt, OUTDATED_DETAIL);
    const saved = await this.ports.parcels.accept(sending.scope, parcel.id, accepted);
    if (saved === 'over') {
      const { id: parcelId, carrierAccountId, reference } = parcel;
      const { businessId } = sending.scope;
      this.ports.signals.answerUnsaved({ businessId, parcelId, carrierAccountId, reference });
    }
    return saved === 'duplicate' ? this.maybeMade(sending, adapter, 'tracking_number_taken') : { kind: 'accepted' };
  }

  /** A refused sign-in or a 429 proves nothing about an earlier call, so it only takes back its own mark. */
  private failureOf(
    sending: Sending,
    adapter: CarrierAdapter | undefined,
    failure: CarrierCallFailure,
  ): Handover | Promise<Handover> {
    const { callStartedAt, attempts } = sending.claim.parcel;
    const { kind } = failure;
    if (kind === 'unavailable' || kind === 'no_answer') return this.maybeMade(sending, adapter, kind);
    if (kind === 'account_changed') {
      return { kind: 'later', why: kind, delaySeconds: ACCOUNT_CHANGED_DELAY_SECONDS, callStartedAt };
    }
    if (kind === 'bucket_empty') {
      return { kind: 'later', why: kind, delaySeconds: failure.retryAfterSeconds, callStartedAt };
    }
    if (kind !== 'rate_limited') return { kind: 'failed', reason: REASON_OF[kind], detail: null, callStartedAt };
    if (attempts + 1 >= MAX_CARRIER_CALLS) {
      return { kind: 'failed', reason: 'carrierRateLimited', detail: null, callStartedAt };
    }
    return { kind: 'later', why: kind, delaySeconds: waitOf(failure.retryAfterSeconds), callStartedAt };
  }

  /**
   * The carrier may have the parcel. The row says whether a call was started at all: the mark is the call's first step,
   * so when saving it is what failed, nothing was sent.
   */
  private async maybeMade(
    { scope, claim }: Sending,
    adapter: CarrierAdapter | undefined,
    why: string,
  ): Promise<Handover> {
    const { callStartedAt, attempts } = (await this.ports.parcels.find(scope, claim.parcel.id)) ?? claim.parcel;
    if (callStartedAt === null) return { kind: 'again', why: 'not_started' };
    if (attempts < MAX_CARRIER_CALLS && canAskAgain(adapter)) return { kind: 'again', why };
    return noAnswer(callStartedAt);
  }
}

/** The end of a refused parcel; a refusal says nothing of an earlier create that may still be under way (B1). */
const refusedAs = (
  { reason, detail }: ParcelRejection,
  { isAlone }: Answer,
  { callStartedAt }: ParcelRecord,
): Handover => ({
  kind: 'failed',
  reason,
  detail: detailOf(detail),
  callStartedAt: isAlone ? null : callStartedAt,
});

/** The end of a parcel the carrier may have: a person decides what to do about it. */
const noAnswer = (callStartedAt: Date | null, detail: string | null = null): Handover => ({
  kind: 'failed',
  reason: 'carrierNoAnswer',
  detail,
  callStartedAt,
});

/** How many seconds after a create the carrier can no longer make its parcel. */
const fullGraceOf = ({ capabilities }: CarrierAdapter): number =>
  Math.max(CARRIER_LIMITS.createGraceSeconds, capabilities.lateCreateSeconds ?? 0);

/** How long before `now` a create started; for ever when there was none. */
const secondsBetween = (startedAt: Date | null, now: Date): number =>
  startedAt === null ? Infinity : (now.getTime() - startedAt.getTime()) / MS_PER_SECOND;

/**
 * How many seconds after a create a carrier's "none" is proof. One that dedupes needs none: it would answer the late
 * parcel again. That holds for the same version of the order only, or an old one would pass for the new.
 */
const graceOf = (adapter: CarrierAdapter, sameVersion: boolean): number =>
  adapter.capabilities.idempotentReference && sameVersion ? 0 : fullGraceOf(adapter);

/** Puts the parcel off for the rest of the grace, unless it has no call left to ask again with. */
const tooEarly = ({ attempts, callStartedAt }: ParcelRecord, delaySeconds: number): Handover =>
  attempts + 1 >= MAX_CARRIER_CALLS
    ? noAnswer(callStartedAt)
    : { kind: 'later', why: 'create_grace', delaySeconds, callStartedAt };

/**
 * The end of a parcel an earlier call may have made, when asking again could make a second, ship an old
 * version or ask another login.
 */
function hopelessRetryOf(
  { callStartedAt, attempts, inputHash, loginStamp }: ParcelRecord,
  adapter: CarrierAdapter | undefined,
  { hash, account }: { readonly hash: string; readonly account: CarrierAccountRecord },
): Handover | null {
  if (callStartedAt === null) return null;
  if (attempts >= MAX_CARRIER_CALLS || !canAskAgain(adapter)) return noAnswer(callStartedAt);
  const isOutdated = loginStamp !== loginStampOf(account) || (adapter?.findParcel === undefined && inputHash !== hash);
  return isOutdated ? noAnswer(callStartedAt, OUTDATED_DETAIL) : null;
}
