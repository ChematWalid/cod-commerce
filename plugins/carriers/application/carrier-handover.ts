import { type CarrierAdapter, type TenantScope } from '@cod/shared';
import { ACCOUNT_CHANGED_DELAY_SECONDS, MAX_CARRIER_CALLS, OUTDATED_DETAIL } from '../domain/constants';
import { markOfCallAt } from '../domain/dispatch-wait';
import { loginStampOf } from '../domain/login-stamp';
import { hashOf, type parcelInputOf } from '../domain/parcel-input';
import type { CarrierAccountRecord } from '../domain/ports/account-store.port';
import type { DispatchOrders, ParcelProducts } from '../domain/ports/dispatch-orders.port';
import type { DispatchSignals, OrderParcels, ParcelStore } from '../domain/ports/dispatch-job.port';
import type { ReturnedGoods } from '../domain/ports/returned-goods.port';
import { waitOf } from '../domain/retry-after';
import { canAskAgain, provesNotFound } from '../domain/unanswered';
import type { CarrierAdapterRegistry } from './adapter-registry';
import { type CarrierCallFailure, type CarrierCallResult, type CarrierCalls, type CarrierWork } from './carrier-calls';
import {
  type Answer,
  fullGraceOf,
  graceOf,
  type Handover,
  hopelessRetryOf,
  noAnswer,
  type NotAsked,
  notConfirmed,
  notReached,
  refusedAs,
  secondsBetween,
  tooEarly,
} from './handover-ends';
import { OwnStepError, ownStep } from './own-step';
import { acceptedOf, createHashOf, inputOf, versionOf } from './parcel-answer';
import type { ParcelClaim, ParcelFailure } from './parcel-settlement';

/** What {@link CarrierHandover} works with. */
export interface HandoverPorts {
  readonly calls: Pick<CarrierCalls, 'call'>;
  readonly adapters: Pick<CarrierAdapterRegistry, 'find'>;
  readonly orders: Pick<DispatchOrders, 'findForDispatch'>;
  readonly products: ParcelProducts;
  readonly returnedGoods: ReturnedGoods;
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
  /** Whether the order still may leave: it may have been cancelled since the dispatch was asked. */
  readonly isConfirmed: boolean;
  readonly earlierCall: EarlierCall;
}

interface EarlierCall {
  mayHaveMadeItAt: Date | null;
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

/** The carrier, ready to be asked. */
interface Asking {
  readonly adapter: CarrierAdapter;
  readonly account: Parameters<CarrierWork<unknown>>[1];
  readonly call: Parameters<CarrierWork<unknown>>[2];
  readonly sinceSeconds: number;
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
    const input = await inputOf(this.ports, scope, { reference, order, account, adapter });
    if (input === null) return { kind: 'failed', reason: 'exchangeUnavailable', detail: null, callStartedAt };
    const hash = hashOf(input);
    const hopeless = hopelessRetryOf(parcel, adapter, { hash, account });
    if (hopeless !== null) return hopeless;
    const earlierCall = { mayHaveMadeItAt: callStartedAt };
    const sending = { scope, claim, input, hash, isConfirmed: order.status === 'Confirmed', earlierCall };
    return this.verdictOf(sending, adapter, await this.ports.calls.call(scope, account.id, this.workOf(sending)));
  }

  /**
   * The mark of a create is committed before the adapter is asked, so a parcel that may be at the carrier always says so
   * (B1). Asking for an earlier one leaves that mark alone: the grace runs from the create. `inputHash` names the one
   * version every create that may have made a parcel was of, or none, until one is known to have made it (issue 691).
   * An order that is no longer confirmed is still asked for, never created (R23).
   */
  private workOf(sending: Sending): CarrierWork<Answer | NotAsked> {
    const { callStartedAt, loginStamp } = sending.claim.parcel;
    return async (adapter, account, call) => {
      if (callStartedAt !== null && loginStamp !== loginStampOf(account))
        throw new OwnStepError(new LoginChangedError());
      const sinceSeconds = secondsBetween(callStartedAt, this.ports.now());
      const asking = { adapter, account, call, sinceSeconds };
      const earlier = await this.earlierOf(sending, asking);
      return earlier ?? this.create(sending, asking);
    };
  }

  private async earlierOf(
    { scope, claim, input, hash }: Sending,
    { adapter, account, call, sinceSeconds }: Asking,
  ): Promise<Answer | NotAsked | null> {
    const { reference, attempts, callStartedAt, inputHash } = claim.parcel;
    if (callStartedAt === null || adapter.findParcel === undefined) return null;
    await this.mark(scope, claim, { attempts: attempts + 1 });
    call.signal.throwIfAborted();
    const found = await adapter.findParcel(account, reference, call);
    if (found !== null) {
      const outcome = found.reference === reference ? found : undefined;
      return { outcome, hash: inputHash, startedAt: callStartedAt, isAlone: true };
    }
    const isSameVersion = inputHash === hash;
    const waitSeconds = graceOf(adapter, isSameVersion) - sinceSeconds;
    if (waitSeconds > 0) return { end: tooEarly(claim.parcel, waitSeconds) };
    const dedupes = adapter.capabilities.idempotentReference && isSameVersion;
    const isNoneProof = provesNotFound(adapter, { isExchange: input.exchangeOf !== null });
    return dedupes || isNoneProof ? null : { end: noAnswer(callStartedAt) };
  }

  /** Asks for a new parcel, its mark saved first. */
  private async create(
    { scope, claim, input, hash, isConfirmed, earlierCall }: Sending,
    { adapter, account, call, sinceSeconds }: Asking,
  ): Promise<Answer | NotAsked> {
    const { reference, attempts, callStartedAt, inputHash } = claim.parcel;
    const isAlone = sinceSeconds >= fullGraceOf(adapter);
    const hasLooked = adapter.findParcel !== undefined;
    const isProvenNone = isAlone && hasLooked && provesNotFound(adapter, { isExchange: input.exchangeOf !== null });
    if (!isConfirmed) return { end: notConfirmed(claim.parcel, isProvenNone) };
    if (isProvenNone) earlierCall.mayHaveMadeItAt = null;
    const markedAt = markOfCallAt(this.ports.now(), claim.parcel);
    await this.mark(scope, claim, {
      callStartedAt: markedAt,
      attempts: attempts + 1,
      ...createHashOf(claim.parcel, hash),
      openingAllowed: input.openingAllowed,
      loginStamp: loginStampOf(account),
    });
    call.signal.throwIfAborted();
    const outcomes = await adapter.createParcels(account, [input], call);
    const outcome = outcomes.find((candidate) => candidate.reference === reference);
    return {
      outcome,
      hash: versionOf(outcome, adapter, { callStartedAt, inputHash, hash }),
      startedAt: callStartedAt ?? markedAt,
      isAlone,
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
    result: CarrierCallResult<Answer | NotAsked>,
  ): Promise<Handover> {
    if (!result.ok) return this.failureOf(sending, adapter, result.failure);
    const { parcel } = sending.claim;
    if ('end' in result.value) return result.value.end;
    const { outcome, hash, startedAt } = result.value;
    if (outcome?.kind === 'rejected') {
      return refusedAs(outcome, result.value, parcel);
    }
    const accepted = outcome === undefined ? null : acceptedOf(outcome);
    if (accepted === null) return this.maybeMade(sending, adapter, 'answer_unusable');
    if (hash !== sending.hash) return noAnswer(startedAt, OUTDATED_DETAIL);
    const sent = { ...accepted, inputHash: sending.hash };
    const saved = await this.ports.parcels.accept(sending.scope, parcel.id, sent);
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
    const { attempts } = sending.claim.parcel;
    const callStartedAt = sending.earlierCall.mayHaveMadeItAt;
    const { kind } = failure;
    const unsent = notReached(failure, { ...sending.claim.parcel, callStartedAt });
    if (unsent !== null) return unsent;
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
