import type { TenantScope } from '@cod/shared';
import {
  TAKEOVER_EVENT_ASK_AGAIN_MS,
  TAKEOVER_EVENT_PARCELS,
  TAKEOVER_NONE_ASK_AGAIN_MS,
  TAKEOVER_RUN_PARCELS,
  TAKEOVER_SETTLED_AFTER_MS,
  TAKEOVER_TIMED_ASK_AGAIN_MS,
  TAKEOVER_WINDOW_MS,
} from '../domain/constants';
import type { ParcelRecord } from '../domain/parcel';
import type { CarrierAccountStore } from '../domain/ports/account-store.port';
import type { AcceptedParcel, OrderParcels, ParcelStore } from '../domain/ports/dispatch-job.port';
import type { DispatchOrders } from '../domain/ports/dispatch-orders.port';
import type { WorkerScopes } from '../domain/ports/price-sync.port';
import type {
  CarrierWord,
  DoubtEnd,
  DueUnconfirmed,
  TakeoverSignals,
  UnconfirmedParcels,
  UnconfirmedQuery,
} from '../domain/ports/takeover.port';
import { errorNameOf, type OwnOrderFailedError } from '../domain/errors';
import { loginStampOf } from '../domain/login-stamp';
import { provesNotFound, unconfirmedOf } from '../domain/unanswered';
import type { CarrierCallFailure, CarrierCalls } from './carrier-calls';
import { acceptedOf } from './parcel-answer';
import type { LookupTurns } from './lookup-turns';
import type { SentVersion } from './sent-version';
import type { DoubtSettlement } from './doubt-settlement';
import { notingWhenOwnOrderFails } from './own-order';

/** What {@link ParcelTakeoverService} works with. */
export interface TakeoverPorts {
  readonly unconfirmed: UnconfirmedParcels;
  readonly parcels: Pick<ParcelStore, 'find'> &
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
  readonly version: Pick<SentVersion, 'isOutdated'>;
  readonly doubts: Pick<DoubtSettlement, 'carrierHasIt' | 'neverSent'>;
  readonly signals: TakeoverSignals;
  readonly turns: Pick<LookupTurns, 'take' | 'giveBack'>;
  readonly now: () => Date;
}

/** The tracking numbers one report of a carrier named, and when it reached us. */
export interface CarrierReport {
  readonly trackingNumbers: readonly string[];
  readonly reportedAt: Date;
}

type Looked =
  | { readonly kind: 'found'; readonly accepted: AcceptedParcel }
  | { readonly kind: 'none'; readonly isProof: boolean }
  | { readonly kind: 'refused' }
  | { readonly kind: 'unanswered'; readonly called: boolean };

const wordOf = ({ kind }: Looked): CarrierWord => (kind === 'found' || kind === 'none' ? 'answered' : 'silent');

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

const UNKNOWN_SYSTEM = 'unknown';

const isSettled = ({ callStartedAt }: ParcelRecord, askedAt: Date): boolean =>
  callStartedAt !== null && askedAt.getTime() - callStartedAt.getTime() >= TAKEOVER_SETTLED_AFTER_MS;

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
    for (const number of await this.ports.unconfirmed.handledAmong(scope, carrierAccountId, [...wanted])) {
      wanted.delete(number);
    }
    if (wanted.size === 0) return 'done';
    const query = { ...this.queryOf(TAKEOVER_EVENT_ASK_AGAIN_MS, TAKEOVER_EVENT_PARCELS), numbers: [...wanted] };
    for (const parcel of await this.ports.unconfirmed.unconfirmed(scope, carrierAccountId, query)) {
      await this.askFor(scope, parcel, wanted);
      if (wanted.size === 0) return 'done';
    }
    // However lately asked: only an answer since the report arrived settles a parcel.
    const askedBefore = new Date(this.ports.now().getTime() + 1);
    const left = { ...query, askedBefore, answeredBefore: reportedAt, limit: 1, numbers: [...wanted] };
    return (await this.ports.unconfirmed.unconfirmed(scope, carrierAccountId, left)).length > 0 ? 'unanswered' : 'done';
  }

  private async askFor(scope: TenantScope, parcel: ParcelRecord, wanted: Set<string>): Promise<void> {
    if (!(await this.ports.turns.take(scope, parcel))) return;
    const looked = await this.look(scope, parcel);
    const isLeftToAskAtOnce = looked.kind === 'unanswered' && !looked.called;
    if (isLeftToAskAtOnce) return this.ports.turns.giveBack(scope, parcel);
    await this.ports.unconfirmed.asked(scope, parcel.id, this.ports.now(), wordOf(looked));
    if (looked.kind === 'found') wanted.delete(looked.accepted.trackingNumber);
    await this.settle(scope, parcel, looked);
  }

  /** The timed check of every business; one parcel that fails does not stop the others. */
  async runDue(): Promise<{ checked: number; failed: number }> {
    const counts = { checked: 0, failed: 0 };
    const query = this.queryOf(TAKEOVER_TIMED_ASK_AGAIN_MS, TAKEOVER_RUN_PARCELS);
    for (const { id, businessId } of await this.ports.due.unconfirmedDue(query)) {
      try {
        await this.check(await this.ports.scopes.of(businessId), id);
        counts.checked += 1;
      } catch (error: unknown) {
        counts.failed += 1;
        this.faulted({ id, businessId }, error);
      }
    }
    return counts;
  }

  private faulted({ id: parcelId, businessId }: OwnOrderFailedError['parcel'], error: unknown): void {
    this.ports.signals.takeoverFaulted({ parcelId, businessId, error: errorNameOf(error) });
  }

  private async check(scope: TenantScope, parcelId: string): Promise<void> {
    const parcel = await this.ports.parcels.find(scope, parcelId);
    if (parcel === null || !(await this.ports.turns.take(scope, parcel))) return;
    const looked = await this.look(scope, parcel).catch(async (error: unknown) => {
      await this.ports.unconfirmed.asked(scope, parcelId, this.ports.now(), 'silent');
      throw error;
    });
    await this.ports.unconfirmed.asked(scope, parcelId, this.ports.now(), wordOf(looked));
    await this.settle(scope, parcel, looked);
  }

  private queryOf(askAgainMs: number, limit: number): UnconfirmedQuery {
    const now = this.ports.now().getTime();
    return {
      askedBefore: new Date(now - askAgainMs),
      since: new Date(now - TAKEOVER_WINDOW_MS),
      noneAnsweredBefore: new Date(now - TAKEOVER_NONE_ASK_AGAIN_MS),
      settledAfterMs: TAKEOVER_SETTLED_AFTER_MS,
      limit,
    };
  }

  private async look(scope: TenantScope, parcel: ParcelRecord): Promise<Looked> {
    const ofOrder = await this.ports.parcels.ofOrders(scope, [parcel.codOrderId]);
    if (!unconfirmedOf(ofOrder).some(({ id }) => id === parcel.id)) return { kind: 'none', isProof: false };
    const askedAt = this.ports.now();
    const { carrierAccountId, reference } = parcel;
    const isExchange = await this.isExchange(scope, parcel);
    const result = await this.ports.calls.call(scope, carrierAccountId, async (adapter, account, call) => {
      if (adapter.findParcel === undefined) return { outcome: null, isNoneProof: false };
      const outcome = await adapter.findParcel(account, reference, call);
      const isSameLogin = parcel.loginStamp === loginStampOf(account);
      return { outcome, isNoneProof: isSameLogin && provesNotFound(adapter, { isExchange }) };
    });
    if (!result.ok) {
      const { kind } = result.failure;
      return RETRYABLE.has(kind) ? { kind: 'unanswered', called: !NOT_CALLED.has(kind) } : { kind: 'refused' };
    }
    const { outcome, isNoneProof } = result.value;
    if (outcome === null) return { kind: 'none', isProof: isNoneProof && isSettled(parcel, askedAt) };
    if (outcome.reference !== reference) return { kind: 'none', isProof: false };
    if (outcome.kind === 'rejected') return { kind: 'none', isProof: true };
    const accepted = acceptedOf(outcome);
    return accepted === null ? { kind: 'none', isProof: false } : { kind: 'found', accepted };
  }

  private async isExchange(scope: TenantScope, { storeId, codOrderId }: ParcelRecord): Promise<boolean> {
    const [order] = await this.ports.orders.findForDispatch(scope, [storeId], [codOrderId]);
    return order === undefined || order.exchange !== null;
  }

  private async settle(scope: TenantScope, parcel: ParcelRecord, looked: Looked): Promise<void> {
    if (looked.kind === 'found') return this.adopt(scope, parcel, looked.accepted);
    if (looked.kind !== 'none' || !looked.isProof) return;
    const settled = await this.ports.doubts.neverSent(scope, parcel.id, 'carrier');
    if (settled !== 'settled') return;
    const account = await this.ports.accounts.find(scope, parcel.carrierAccountId);
    this.doubtEnded(scope, parcel, { system: account?.system ?? UNKNOWN_SYSTEM, result: 'none' });
  }

  private async adopt(scope: TenantScope, parcel: ParcelRecord, accepted: AcceptedParcel): Promise<void> {
    const account = await this.ports.accounts.find(scope, parcel.carrierAccountId);
    if (account === null) return;
    const { system } = account;
    const isOutdated = (tx: TenantScope, locked: ParcelRecord) => this.ports.version.isOutdated(tx, locked);
    const adoption = await notingWhenOwnOrderFails(
      (isNoteOnly) =>
        this.ports.doubts.carrierHasIt(scope, parcel.id, { accepted, by: 'carrier', isOutdated, isNoteOnly }),
      (error) => {
        this.faulted(error.parcel, error.cause);
      },
    );
    if (adoption?.kind === 'ownOrder') {
      this.doubtEnded(scope, parcel, { system, result: 'own_order', ownOrderId: adoption.codOrderId });
    }
    if (adoption?.kind === 'notAdopted' && adoption.isNewlyFound) {
      this.doubtEnded(scope, parcel, { system, result: 'not_adopted' });
    }
    if (adoption?.kind !== 'adopted') return;
    const { outdated, heldIn } = adoption;
    const { id: parcelId, carrierAccountId } = parcel;
    const taken = { parcelId, businessId: scope.businessId, system, carrierAccountId, outdated, heldIn };
    this.ports.signals.takenOver(taken);
  }

  private doubtEnded(
    { businessId }: TenantScope,
    { id: parcelId, codOrderId }: ParcelRecord,
    end: Pick<DoubtEnd, 'system' | 'result' | 'ownOrderId'>,
  ): void {
    this.ports.signals.doubtEnded({ parcelId, codOrderId, businessId, ...end });
  }
}
