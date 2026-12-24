import type { TenantScope } from '@cod/shared';
import {
  OUTDATED_DETAIL,
  TAKEOVER_EVENT_ASK_AGAIN_MS,
  TAKEOVER_EVENT_PARCELS,
  TAKEOVER_RUN_PARCELS,
  TAKEOVER_TIMED_ASK_AGAIN_MS,
  TAKEOVER_WINDOW_MS,
} from '../domain/constants';
import type { ParcelRecord } from '../domain/parcel';
import { hashOf } from '../domain/parcel-input';
import type { CarrierAccountStore } from '../domain/ports/account-store.port';
import type { AcceptedParcel, OrderParcels, ParcelStore } from '../domain/ports/dispatch-job.port';
import type { DispatchOrders, ParcelProducts } from '../domain/ports/dispatch-orders.port';
import type { WorkerScopes } from '../domain/ports/price-sync.port';
import type { DueUnconfirmed, TakeoverSignals, UnconfirmedParcels } from '../domain/ports/takeover.port';
import { mayBeTakenOver } from '../domain/unanswered';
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
  readonly settlement: Pick<ParcelSettlement, 'takeOver'>;
  readonly signals: TakeoverSignals;
  readonly now: () => Date;
}

/** What asking the carrier about one parcel came to. */
type Looked =
  | { readonly kind: 'found'; readonly accepted: AcceptedParcel }
  /** `certain`: it has none, or says it will not carry it. */
  | { readonly kind: 'none'; readonly certain: boolean }
  /** No usable answer now; a later try may get one. */
  | { readonly kind: 'unanswered' };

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
   * over when the carrier answers its reference with one of them. `unanswered`: hear the report again later, asked only
   * when it names no parcel we know, so a lookup that keeps failing never holds back another parcel's news.
   */
  async byNumbers(
    scope: TenantScope,
    carrierAccountId: string,
    trackingNumbers: readonly string[],
  ): Promise<'done' | 'unanswered'> {
    const wanted = new Set(trackingNumbers);
    const known = await this.ports.parcels.ofTracking(scope, carrierAccountId, [...wanted]);
    for (const { trackingNumber } of known) wanted.delete(trackingNumber ?? '');
    if (wanted.size === 0) return 'done';
    const query = this.queryOf(TAKEOVER_EVENT_ASK_AGAIN_MS, TAKEOVER_EVENT_PARCELS);
    let missed = false;
    for (const parcel of await this.ports.parcels.unconfirmed(scope, carrierAccountId, query)) {
      missed = (await this.askFor(scope, parcel, wanted)) || missed;
      if (wanted.size === 0) return 'done';
    }
    return missed && known.length === 0 ? 'unanswered' : 'done';
  }

  /** Takes `parcel` over if it has one of the `wanted` numbers; true when the carrier could not be asked. */
  private async askFor(scope: TenantScope, parcel: ParcelRecord, wanted: Set<string>): Promise<boolean> {
    const looked = await this.look(scope, parcel);
    // A parcel found under another number is not noted: its own report must still find it.
    if (looked.kind === 'none') await this.noteAsked(scope, parcel, looked.certain);
    if (looked.kind === 'found' && wanted.delete(looked.accepted.trackingNumber)) {
      await this.adopt(scope, parcel, { accepted: looked.accepted, reported: true });
    }
    return looked.kind === 'unanswered';
  }

  /** The timed check of every business; one parcel that fails does not stop the others. */
  async runDue(): Promise<void> {
    const query = this.queryOf(TAKEOVER_TIMED_ASK_AGAIN_MS, TAKEOVER_RUN_PARCELS);
    for (const { id, businessId } of await this.ports.due.unconfirmedDue(query)) {
      try {
        await this.check(await this.ports.scopes.of(businessId), id);
      } catch (error: unknown) {
        const name = error instanceof Error ? error.name : typeof error;
        this.ports.signals.takeoverFaulted({ parcelId: id, businessId, error: name });
      }
    }
  }

  private async check(scope: TenantScope, parcelId: string): Promise<void> {
    const parcel = await this.ports.parcels.find(scope, parcelId);
    if (parcel === null) return;
    const looked = await this.look(scope, parcel);
    // Noted after the answer, so a report that arrives meanwhile still asks for itself.
    await this.ports.parcels.asked(scope, parcel.id, this.ports.now());
    if (looked.kind === 'found') {
      await this.adopt(scope, parcel, { accepted: looked.accepted, reported: false });
    }
  }

  private queryOf(askAgainMs: number, limit: number): Parameters<DueUnconfirmed['unconfirmedDue']>[0] {
    const now = this.ports.now().getTime();
    return { askedBefore: new Date(now - askAgainMs), since: new Date(now - TAKEOVER_WINDOW_MS), limit };
  }

  private async noteAsked(scope: TenantScope, { id }: ParcelRecord, certain: boolean): Promise<void> {
    if (certain) await this.ports.parcels.asked(scope, id, this.ports.now());
  }

  private async look(scope: TenantScope, parcel: ParcelRecord): Promise<Looked> {
    const siblings = await this.ports.parcels.ofOrders(scope, [parcel.codOrderId]);
    if (!mayBeTakenOver(parcel, siblings)) return { kind: 'none', certain: true };
    const { carrierAccountId, reference } = parcel;
    const result = await this.ports.calls.call(scope, carrierAccountId, async (adapter, account, call) =>
      adapter.findParcel === undefined ? null : adapter.findParcel(account, reference, call),
    );
    if (!result.ok) {
      return RETRYABLE.has(result.failure.kind) ? { kind: 'unanswered' } : { kind: 'none', certain: false };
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
    const outdated = !(await this.isCurrent(scope, parcel, account));
    const ref = { parcelId: parcel.id, businessId: scope.businessId, system: account.system };
    if (outdated && !reported) {
      this.ports.signals.leftOutdated(ref);
      return;
    }
    const reasonDetail = outdated ? OUTDATED_DETAIL : null;
    const shipped = await this.ports.settlement.takeOver(scope, parcel.id, { ...accepted, reasonDetail });
    if (shipped === null) return;
    this.ports.signals.takenOver({ ...ref, ...shipped, carrierAccountId: parcel.carrierAccountId, outdated });
  }

  private async isCurrent(
    scope: TenantScope,
    { storeId, codOrderId, reference, inputHash, reasonDetail }: ParcelRecord,
    account: NonNullable<Awaited<ReturnType<CarrierAccountStore['find']>>>,
  ): Promise<boolean> {
    if (reasonDetail === OUTDATED_DETAIL) return false;
    const [order] = await this.ports.orders.findForDispatch(scope, [storeId], [codOrderId]);
    if (order === undefined) return false;
    return hashOf(await inputOf(this.ports.products, scope, { reference, order, account })) === inputHash;
  }
}
