import type { TenantScope } from '@cod/shared';
import {
  OUTDATED_DETAIL,
  TAKEOVER_EVENT_ASK_AGAIN_MS,
  TAKEOVER_EVENT_PARCELS,
  TAKEOVER_NONE_ASK_AGAIN_MS,
  TAKEOVER_RUN_PARCELS,
  TAKEOVER_SETTLED_AFTER_MS,
  TAKEOVER_TIMED_ASK_AGAIN_MS,
  TAKEOVER_WINDOW_MS,
} from '../domain/constants';
import type { ParcelRecord } from '../domain/parcel';
import { hashOf } from '../domain/parcel-input';
import type { CarrierAccountStore } from '../domain/ports/account-store.port';
import type { AcceptedParcel, OrderParcels, ParcelStore } from '../domain/ports/dispatch-job.port';
import type { DispatchOrders, ParcelProducts } from '../domain/ports/dispatch-orders.port';
import type { WorkerScopes } from '../domain/ports/price-sync.port';
import type { ReturnedGoods } from '../domain/ports/returned-goods.port';
import type {
  DueUnconfirmed,
  TakeoverSignals,
  UnconfirmedParcels,
  UnconfirmedQuery,
} from '../domain/ports/takeover.port';
import { mayBeTakenOver } from '../domain/unanswered';
import type { CarrierAdapterRegistry } from './adapter-registry';
import type { CarrierCallFailure, CarrierCalls } from './carrier-calls';
import { acceptedOf, inputOf } from './parcel-answer';
import type { ParcelSettlement } from './parcel-settlement';

/** What {@link ParcelTakeoverService} works with. */
export interface TakeoverPorts {
  readonly parcels: UnconfirmedParcels &
    Pick<ParcelStore, 'find'> &
    Pick<OrderParcels, 'ofOrders'> & {
      ofTracking(
        scope: TenantScope,
        carrierAccountId: string,
        trackingNumbers: readonly string[],
      ): Promise<readonly ParcelRecord[]>;
    };
  readonly due: DueUnconfirmed;
  readonly scopes: WorkerScopes;
  readonly accounts: Pick<CarrierAccountStore, 'find'>;
  readonly calls: Pick<CarrierCalls, 'call'>;
  readonly orders: Pick<DispatchOrders, 'findForDispatch'>;
  readonly products: ParcelProducts;
  readonly returnedGoods: ReturnedGoods;
  readonly adapters: Pick<CarrierAdapterRegistry, 'find'>;
  readonly settlement: Pick<ParcelSettlement, 'takeOver'>;
  readonly signals: TakeoverSignals;
  readonly now: () => Date;
}

/** The tracking numbers one report of a carrier named, and when it reached us. */
export interface CarrierReport {
  readonly trackingNumbers: readonly string[];
  readonly reportedAt: Date;
}

/** What asking the carrier about one parcel came to. */
type Looked =
  | { readonly kind: 'found'; readonly accepted: AcceptedParcel }
  /** `certain`: it has none, or says it will not carry it. */
  | { readonly kind: 'none'; readonly certain: boolean }
  /** No usable answer now; a later try may get one. `called`: the carrier was asked all the same. */
  | { readonly kind: 'unanswered'; readonly called: boolean };

/** The carrier said whether it has the parcel. */
const isAnswered = (looked: Looked): boolean => looked.kind === 'found' || (looked.kind === 'none' && looked.certain);

/** The failures after which no request reached the carrier. */
const NOT_CALLED: ReadonlySet<CarrierCallFailure['kind']> = new Set([
  'bucket_empty',
  'breaker_open',
  'account_changed',
]);

const RETRYABLE: ReadonlySet<CarrierCallFailure['kind']> = new Set([
  'rate_limited',
  'bucket_empty',
  'unavailable',
  'no_answer',
  'breaker_open',
  'account_changed',
]);

/**
 * Takes over the parcels a carrier turns out to have although their create got no answer (issue 662). It asks with the
 * parcel's own account and reference only, so nothing another business made can be adopted. Workers only, never inside
 * a transaction.
 */
export class ParcelTakeoverService {
  constructor(private readonly ports: TakeoverPorts) {}

  /**
   * A carrier reported these numbers for the account. Those we do not know are only a hint to look: a parcel is taken
   * over when the carrier answers its reference with one of them. `unanswered`: hear the report again later, because a
   * number is left and the carrier has not answered about a parcel it may be of since `reportedAt`.
   */
  async byNumbers(
    scope: TenantScope,
    carrierAccountId: string,
    { trackingNumbers, reportedAt }: CarrierReport,
  ): Promise<'done' | 'unanswered'> {
    const wanted = new Set(trackingNumbers);
    const known = await this.ports.parcels.ofTracking(scope, carrierAccountId, [...wanted]);
    for (const { trackingNumber } of known) wanted.delete(trackingNumber ?? '');
    if (wanted.size === 0) return 'done';
    const query = { ...this.queryOf(TAKEOVER_EVENT_ASK_AGAIN_MS, TAKEOVER_EVENT_PARCELS), numbers: [...wanted] };
    for (const parcel of await this.ports.parcels.unconfirmed(scope, carrierAccountId, query)) {
      await this.askFor(scope, parcel, wanted);
      if (wanted.size === 0) return 'done';
    }
    // However lately asked: only an answer since the report arrived settles a parcel.
    const askedBefore = new Date(this.ports.now().getTime() + 1);
    const left = { ...query, askedBefore, answeredBefore: reportedAt, limit: 1, numbers: [...wanted] };
    return (await this.ports.parcels.unconfirmed(scope, carrierAccountId, left)).length > 0 ? 'unanswered' : 'done';
  }

  /** Takes `parcel` over if it has one of the `wanted` numbers. */
  private async askFor(scope: TenantScope, parcel: ParcelRecord, wanted: Set<string>): Promise<void> {
    const looked = await this.look(scope, parcel);
    // Nothing when no call was made: the report is heard again and may ask at once.
    if (looked.kind !== 'unanswered' || looked.called) await this.note(scope, parcel, looked);
    if (looked.kind === 'found' && wanted.delete(looked.accepted.trackingNumber)) {
      await this.adopt(scope, parcel, { accepted: looked.accepted, reported: true });
    }
  }

  /** The timed check of every business; one parcel that fails does not stop the others. */
  async runDue(): Promise<{ checked: number; failed: number }> {
    const counts = { checked: 0, failed: 0 };
    const noneAnsweredBefore = new Date(this.ports.now().getTime() - TAKEOVER_NONE_ASK_AGAIN_MS);
    const query = {
      ...this.queryOf(TAKEOVER_TIMED_ASK_AGAIN_MS, TAKEOVER_RUN_PARCELS),
      noneAnsweredBefore,
      settledAfterMs: TAKEOVER_SETTLED_AFTER_MS,
    };
    for (const { id, businessId } of await this.ports.due.unconfirmedDue(query)) {
      try {
        await this.check(await this.ports.scopes.of(businessId), id);
        counts.checked += 1;
      } catch (error: unknown) {
        counts.failed += 1;
        const name = error instanceof Error ? error.name : typeof error;
        this.ports.signals.takeoverFaulted({ parcelId: id, businessId, error: name });
      }
    }
    return counts;
  }

  private async check(scope: TenantScope, parcelId: string): Promise<void> {
    const parcel = await this.ports.parcels.find(scope, parcelId);
    if (parcel === null) return;
    // Noted whatever came of it, a call or none: else the same parcels stay at the front of every run and one carrier's
    // outage keeps every other parcel unchecked.
    const looked = await this.look(scope, parcel).catch(async (error: unknown) => {
      await this.ports.parcels.asked(scope, parcelId, this.ports.now());
      throw error;
    });
    // Noted after the answer, so a report that arrives meanwhile still asks for itself.
    await this.note(scope, parcel, looked);
    if (looked.kind === 'found') {
      await this.adopt(scope, parcel, { accepted: looked.accepted, reported: false });
    }
  }

  private queryOf(askAgainMs: number, limit: number): UnconfirmedQuery {
    const now = this.ports.now().getTime();
    return { askedBefore: new Date(now - askAgainMs), since: new Date(now - TAKEOVER_WINDOW_MS), limit };
  }

  /**
   * Notes the asking, so a carrier that does not answer about one parcel is not called again at once, and the answer:
   * a report of another number then does not ask for this parcel again.
   */
  private async note(scope: TenantScope, { id }: ParcelRecord, looked: Looked): Promise<void> {
    const number = looked.kind === 'found' ? looked.accepted.trackingNumber : null;
    await this.ports.parcels.asked(scope, id, this.ports.now(), isAnswered(looked) ? number : undefined);
  }

  private async look(scope: TenantScope, parcel: ParcelRecord): Promise<Looked> {
    const siblings = await this.ports.parcels.ofOrders(scope, [parcel.codOrderId]);
    if (!mayBeTakenOver(parcel, siblings)) return { kind: 'none', certain: true };
    const { carrierAccountId, reference } = parcel;
    const result = await this.ports.calls.call(scope, carrierAccountId, async (adapter, account, call) =>
      adapter.findParcel === undefined ? null : adapter.findParcel(account, reference, call),
    );
    if (!result.ok) {
      const { kind } = result.failure;
      if (!RETRYABLE.has(kind)) return { kind: 'none', certain: false };
      return { kind: 'unanswered', called: !NOT_CALLED.has(kind) };
    }
    const outcome = result.value;
    const isOurs = outcome?.kind === 'accepted' && outcome.reference === reference;
    const accepted = isOurs ? acceptedOf(outcome) : null;
    return accepted === null ? { kind: 'none', certain: true } : { kind: 'found', accepted };
  }

  /**
   * A parcel the carrier reports on is moving, so it is recorded whatever version it is of. The timed check leaves one of
   * an older version failed: taking it over would pass its old amount for the order's (issue 691).
   */
  private async adopt(
    scope: TenantScope,
    parcel: ParcelRecord,
    { accepted, reported }: { accepted: AcceptedParcel; reported: boolean },
  ): Promise<void> {
    const account = await this.ports.accounts.find(scope, parcel.carrierAccountId);
    if (account === null) return;
    const ref = { parcelId: parcel.id, businessId: scope.businessId, system: account.system };
    const version = {
      isOutdated: async (tx: TenantScope, locked: ParcelRecord) => !(await this.isCurrent(tx, locked, account)),
      takesOutdated: reported,
    };
    const taken = await this.ports.settlement.takeOver(scope, parcel.id, accepted, version);
    if (taken === null) return;
    if (taken === 'leftOutdated') {
      this.ports.signals.leftOutdated(ref);
      return;
    }
    this.ports.signals.takenOver({ ...ref, ...taken, carrierAccountId: parcel.carrierAccountId });
  }

  private async isCurrent(
    scope: TenantScope,
    { storeId, codOrderId, reference, inputHash, reasonDetail }: ParcelRecord,
    account: NonNullable<Awaited<ReturnType<CarrierAccountStore['find']>>>,
  ): Promise<boolean> {
    if (reasonDetail === OUTDATED_DETAIL) return false;
    const [order] = await this.ports.orders.findForDispatch(scope, [storeId], [codOrderId]);
    if (order === undefined) return false;
    const adapter = this.ports.adapters.find(account.system);
    const input = await inputOf(this.ports, scope, { reference, order, account, adapter, asSent: true });
    return input !== null && hashOf(input) === inputHash;
  }
}
