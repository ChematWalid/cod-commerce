import {
  CARRIER_LIMITS,
  type CarrierAdapter,
  carrierIdSchema,
  type ParcelOutcome,
  type TenantScope,
} from '@cod/shared';
import {
  MAX_CARRIER_CALLS,
  OUTDATED_DETAIL,
  RATE_LIMITED_DEFAULT_DELAY_SECONDS,
  RETRY_AFTER_MAX_SECONDS,
} from '../domain/constants';
import type { ParcelRecord } from '../domain/parcel';
import { hashOf, parcelInputOf } from '../domain/parcel-input';
import type { CarrierAccountRecord } from '../domain/ports/account-store.port';
import type { DispatchOrderFacts, DispatchOrders, ParcelProducts } from '../domain/ports/dispatch-orders.port';
import type { AcceptedParcel, ParcelStore } from '../domain/ports/dispatch-job.port';
import { canAskAgain } from '../domain/unanswered';
import type { CarrierAdapterRegistry } from './adapter-registry';
import type { CarrierCallFailure, CarrierCallResult, CarrierCalls, CarrierWork } from './carrier-calls';
import type { ParcelClaim, ParcelFailure } from './parcel-settlement';

/** What handing one parcel to its carrier came to. */
export type Handover =
  /** The carrier has it, and its tracking number is saved. */
  | { readonly kind: 'accepted' }
  | ({ readonly kind: 'failed' } & ParcelFailure)
  /** Nothing was made; ask again in a while. */
  | { readonly kind: 'later'; readonly why: string; readonly delaySeconds: number; readonly callStartedAt: Date | null }
  /** It may have been made, or our own database failed; the queue's next attempt finds out. */
  | { readonly kind: 'again'; readonly why: string };

/** What {@link CarrierHandover} works with. */
export interface HandoverPorts {
  readonly calls: Pick<CarrierCalls, 'call'>;
  readonly adapters: Pick<CarrierAdapterRegistry, 'find'>;
  readonly orders: Pick<DispatchOrders, 'findForDispatch'>;
  readonly products: ParcelProducts;
  readonly parcels: Pick<ParcelStore, 'find' | 'updateHeld' | 'accept'>;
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
/** How long to leave an account that someone is saving. */
const ACCOUNT_CHANGED_DELAY_SECONDS = 2;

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

/** The carrier's own delay when it is one: an adapter may have read a header that is not a number. */
const waitOf = (seconds: number): number =>
  seconds > 0 ? Math.min(seconds, RETRY_AFTER_MAX_SECONDS) : RATE_LIMITED_DEFAULT_DELAY_SECONDS;

/** The job lost its parcel, so the call must not start. */
class ParcelNotHeldError extends Error {
  override readonly name = 'ParcelNotHeldError';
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
    const input = parcelInputOf({ reference, order, account, products: await this.productsOf(scope, order) });
    const hash = hashOf(input);
    const adapter = this.ports.adapters.find(account.system);
    const hopeless = hopelessRetryOf(parcel, adapter, hash);
    if (hopeless !== null) return hopeless;
    const sending = { scope, claim, input, hash };
    return this.verdictOf(sending, adapter, await this.ports.calls.call(scope, account.id, this.workOf(sending)));
  }

  private productsOf(scope: TenantScope, { storeId, items }: DispatchOrderFacts): ReturnType<ParcelProducts['of']> {
    const ids = items.flatMap(({ productId }) => (productId === null ? [] : [productId]));
    return this.ports.products.of(scope, storeId, ids);
  }

  /** The mark is committed before the adapter is asked, so a parcel that may be at the carrier always says so (B1). */
  private workOf({ scope, claim, input, hash }: Sending): CarrierWork<Answer> {
    const { parcel } = claim;
    const { reference, attempts, callStartedAt, inputHash } = parcel;
    const sent = { inputHash: hash, openingAllowed: input.openingAllowed };
    return async (adapter, account, call) => {
      const again = callStartedAt !== null;
      const counted = { callStartedAt: this.ports.now(), attempts: attempts + 1 };
      await this.mark(scope, claim, again ? counted : { ...counted, ...sent });
      if (again && adapter.findParcel !== undefined) {
        // The time may have run out while we saved; a call the caller gave up on must not start.
        call.signal.throwIfAborted();
        const outcome = await adapter.findParcel(account, reference, call);
        if (outcome !== null)
          return { outcome: outcome.reference === reference ? outcome : undefined, hash: inputHash };
        // The carrier has none, so from here on it can only have this version.
        await this.mark(scope, claim, sent);
      }
      call.signal.throwIfAborted();
      const outcomes = await adapter.createParcels(account, [input], call);
      return { outcome: outcomes.find((candidate) => candidate.reference === reference), hash };
    };
  }

  private async mark(
    scope: TenantScope,
    { parcel, lease }: ParcelClaim,
    patch: Parameters<ParcelStore['updateHeld']>[3],
  ): Promise<void> {
    if (!(await this.ports.parcels.updateHeld(scope, parcel.id, lease, patch))) throw new ParcelNotHeldError();
  }

  private async verdictOf(
    sending: Sending,
    adapter: CarrierAdapter | undefined,
    result: CarrierCallResult<Answer>,
  ): Promise<Handover> {
    if (!result.ok) return this.failureOf(sending, adapter, result.failure);
    const { outcome, hash } = result.value;
    if (outcome?.kind === 'rejected') {
      return { kind: 'failed', reason: outcome.reason, detail: detailOf(outcome.detail), callStartedAt: null };
    }
    const accepted = outcome === undefined ? null : acceptedOf(outcome);
    if (accepted === null) return this.maybeMade(sending, adapter, 'answer_unusable');
    const { parcel } = sending.claim;
    if (hash !== sending.hash) return outdated(parcel.callStartedAt);
    const saved = await this.ports.parcels.accept(sending.scope, parcel.id, accepted);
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
    return { kind: 'failed', reason: 'carrierNoAnswer', detail: null, callStartedAt };
  }
}

const outdated = (callStartedAt: Date | null): Handover => ({
  kind: 'failed',
  reason: 'carrierNoAnswer',
  detail: OUTDATED_DETAIL,
  callStartedAt,
});

/** The end of a parcel an earlier call may have made, when asking again could make a second or ship an old version. */
function hopelessRetryOf(
  { callStartedAt, attempts, inputHash }: ParcelRecord,
  adapter: CarrierAdapter | undefined,
  hash: string,
): Handover | null {
  if (callStartedAt === null) return null;
  if (attempts >= MAX_CARRIER_CALLS || !canAskAgain(adapter)) {
    return { kind: 'failed', reason: 'carrierNoAnswer', detail: null, callStartedAt };
  }
  return adapter?.findParcel === undefined && inputHash !== hash ? outdated(callStartedAt) : null;
}
