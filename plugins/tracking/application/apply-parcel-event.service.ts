import { randomUUID } from 'node:crypto';
import {
  isParcelEnd,
  judgeParcelEvent,
  type ParcelEnd,
  type ParcelEventJudgement,
  type ParcelEventOutcome,
  TERMINAL_TRACKING_STATUSES,
  type TenantScope,
  type TrackingStatus,
} from '@cod/shared';
import { STAGE_AT_DISPATCH } from '../domain/constants';
import { LossOutsideItsOwnActionError } from '../domain/errors';
import { movesByHand } from '../domain/hand-moves';
import { lossRefusalOf } from '../domain/loss';
import type {
  MarkedLoss,
  OpenParcelActions,
  ParcelAccounts,
  ParcelEndActivity,
  ParcelEventInput,
  ParcelEvents,
  ParcelHistory,
  ParcelHistoryRow,
  ScopedTransactions,
  TrackedOrderCopy,
  TrackedOrders,
  TrackedParcel,
  TrackedParcels,
} from '../domain/ports/apply-parcel-event.port';
import type { NewParcelEnd, ParcelEnds } from '../domain/ports/parcel-ends.port';
import type { ParcelEventSignals } from '../domain/ports/signals.port';
import type { RecordedEnds } from './recorded-ends';

/** What applying needs. */
export interface ApplyParcelEventPorts {
  readonly transactions: ScopedTransactions;
  readonly parcels: TrackedParcels;
  readonly accounts: ParcelAccounts;
  readonly actions: OpenParcelActions;
  readonly orders: TrackedOrders;
  readonly history: ParcelHistory;
  readonly ends: Pick<ParcelEnds, 'record'>;
  readonly recordedEnds: Pick<RecordedEnds, 'presentOf'>;
  readonly events: ParcelEvents;
  readonly activity: ParcelEndActivity;
  readonly signals: ParcelEventSignals;
  readonly now: () => Date;
}

type HeardEvent = Omit<ParcelEventInput, 'status'> & {
  readonly status: TrackingStatus | null;
  readonly reason?: string;
};

/** One event on a parcel held under its locks. */
interface Held {
  readonly tx: TenantScope;
  readonly parcel: TrackedParcel;
  readonly input: HeardEvent;
}

const refuseUnannouncedLoss = (status: TrackingStatus | null): void => {
  if (status === 'lost') throw new LossOutsideItsOwnActionError();
};

const rowOf = (
  { parcel, input }: Held,
  { status, at }: { status: TrackingStatus | null; at: Date },
  note: string | null,
): ParcelHistoryRow => ({
  parcelId: parcel.id,
  storeId: parcel.storeId,
  codOrderId: parcel.codOrderId,
  kind: note === null ? 'status' : 'note',
  status,
  rawStatus: input.rawStatus,
  occurredAt: at,
  source: input.source,
  actorId: input.actorId ?? null,
  note,
  driverPhone: input.driverPhone ?? null,
});

const endOf = ({ parcel, input }: Held, end: ParcelEnd, endedAt: Date): NewParcelEnd => ({
  parcelId: parcel.id,
  storeId: parcel.storeId,
  codOrderId: parcel.codOrderId,
  end,
  endedAt,
  source: input.source,
  rawStatus: input.rawStatus,
  actorId: input.actorId ?? null,
  reason: input.reason ?? null,
  stageBefore: parcel.trackingStatus ?? STAGE_AT_DISPATCH,
});

/** Whether the parcel already stands as the carrier says. A word mapped only since it was stored still moves it. */
const isKnown = (parcel: TrackedParcel, { rawStatus, status }: HeardEvent): boolean =>
  rawStatus === parcel.rawStatus && (status === null || status === parcel.trackingStatus);

/** Why a parcel takes no event. While the dispatch worker has not committed, the caller's retry applies it. */
const closedAs = (state: string | undefined): ParcelEventOutcome => (state === 'dispatching' ? 'busy' : 'inactive');

const rawOf = ({ rawStatus }: HeardEvent) => (rawStatus === null ? {} : { rawStatus });
const rawCopyOf = ({ rawStatus }: HeardEvent) => (rawStatus === null ? {} : { rawTrackingStatus: rawStatus });

/**
 * The one way a parcel changes stage (ADR 0016): carrier webhooks and polls, staff updates and validations all pass
 * here. One transaction: the event's key, the parcel, its history, the order's copy and move, and the outbox event
 * commit together or not at all.
 */
export class ApplyParcelEventService {
  constructor(private readonly ports: ApplyParcelEventPorts) {}

  async apply(scope: TenantScope, input: ParcelEventInput): Promise<ParcelEventOutcome> {
    refuseUnannouncedLoss(input.status);
    return this.heard(scope, input);
  }

  markLost(scope: TenantScope, { parcelId, reason, lostAt, actorId }: MarkedLoss): Promise<ParcelEventOutcome> {
    const said = { status: 'lost', rawStatus: null, source: 'staff', actorId, reason } as const;
    return this.heard(scope, { ...said, parcelId, occurredAt: lostAt, eventKey: `staff:lost:${randomUUID()}` });
  }

  private heard(scope: TenantScope, input: HeardEvent): Promise<ParcelEventOutcome> {
    const ref = { businessId: scope.businessId, parcelId: input.parcelId, source: input.source };
    return this.ports.signals.applying(ref, () => this.applied(scope, input));
  }

  private applied(scope: TenantScope, input: HeardEvent): Promise<ParcelEventOutcome> {
    return this.ports.transactions.run(scope, async (tx) => {
      const found = await this.ports.parcels.find(tx, input.parcelId);
      if (found === null) return 'not-found';
      await this.ports.orders.lock(tx, found);
      const parcel = await this.ports.parcels.lock(tx, input.parcelId);
      if (parcel?.state !== 'dispatched') return closedAs(parcel?.state);
      const held = { tx, parcel, input };
      const refused = await this.refusedToMember(held);
      if (refused !== null) return refused;
      // Under the lock, so two polls that heard the same change apply it once.
      if (input.isCurrent === true && isKnown(parcel, input)) return 'unchanged';
      return (await this.isNew(held)) ? this.judged(held) : 'duplicate';
    });
  }

  /** Records the event's key; false when the parcel had it already. */
  private async isNew({ tx, parcel, input }: Held): Promise<boolean> {
    if (!(await this.ports.history.claim(tx, parcel, input.eventKey))) return false;
    // Whatever a carrier tells of a parcel, it has it: "no such parcel" is counted from the start again (D5524).
    if (input.source === 'carrier') await this.ports.parcels.update(tx, parcel.id, { unknownChecks: 0 });
    return true;
  }

  /** Why a member may not move the parcel, read under its lock; what the carrier reports always counts (D5215). */
  private async refusedToMember({ tx, parcel, input }: Held): Promise<ParcelEventOutcome | null> {
    if (input.source !== 'staff' || input.status === null) return null;
    // First: the move that ended it also cleared why a member might.
    if (parcel.trackingStatus !== null && TERMINAL_TRACKING_STATUSES.includes(parcel.trackingStatus)) {
      return 'after-terminal';
    }
    const refused =
      input.status === 'lost'
        ? await this.lossRefused(tx, parcel, input)
        : await this.notByHand(tx, parcel, input.status);
    if (refused !== null) return refused;
    // A member waits for the carrier's answer to what was asked before.
    return (await this.ports.actions.hasOpenChange(tx, parcel.id)) ? 'busy' : null;
  }

  private async lossRefused(
    tx: TenantScope,
    parcel: TrackedParcel,
    { occurredAt }: HeardEvent,
  ): Promise<ParcelEventOutcome | null> {
    const status = await this.ports.orders.statusOf(tx, parcel);
    return lossRefusalOf({ status, dispatchedAt: parcel.dispatchedAt }, occurredAt);
  }

  private async notByHand(
    tx: TenantScope,
    { carrierAccountId, carrierDeletedAt }: TrackedParcel,
    status: TrackingStatus,
  ): Promise<ParcelEventOutcome | null> {
    const carrier = await this.ports.accounts.of(tx, carrierAccountId);
    return movesByHand(carrier, carrierDeletedAt, status) ? null : 'not-manual';
  }

  private async judged(held: Held): Promise<ParcelEventOutcome> {
    const { parcel, input } = held;
    const { trackingStatus, lastEventAt } = parcel;
    if (trackingStatus === null) return 'inactive';
    if (input.onlyFrom !== undefined && input.onlyFrom !== trackingStatus) return 'unchanged';
    const current = { status: trackingStatus, lastEventAt: lastEventAt ?? new Date(0) };
    // `onlyFrom` already guards a newer stage, so the same stage heard again must not make the event stale.
    const isRepeated = input.onlyFrom !== undefined && input.occurredAt < current.lastEventAt;
    const event = isRepeated ? { ...input, occurredAt: current.lastEventAt } : input;
    const verdict = judgeParcelEvent(current, event, this.ports.now());
    const noted = await this.noteOf(held, verdict);
    const outcome = await this.enact(held, verdict);
    const moved = outcome === 'applied';
    if (noted && !moved) return 'note-only';
    return outcome;
  }

  /** A courier's note is kept whatever the event does to the stage. */
  private async noteOf(held: Held, { at }: ParcelEventJudgement): Promise<boolean> {
    const { tx, parcel, input } = held;
    if (input.note === undefined) return false;
    await this.ports.history.append(tx, rowOf(held, { status: input.status, at }, input.note));
    await this.ports.orders.copy(tx, parcel.codOrderId, { hasCourierNotes: true });
    return true;
  }

  private async enact(held: Held, verdict: ParcelEventJudgement): Promise<ParcelEventOutcome> {
    const { tx, parcel, input } = held;
    const { outcome, at } = verdict;
    if (outcome === 'applied') await this.move(held, verdict);
    if (outcome === 'unchanged') {
      await this.ports.parcels.update(tx, parcel.id, { lastEventAt: at, ...rawOf(input) });
      if (input.rawStatus !== null) await this.ports.orders.copy(tx, parcel.codOrderId, rawCopyOf(input));
    }
    if (outcome === 'after-terminal') await this.dispute(held, at);
    // An unmapped word never moves `lastEventAt`: an earlier-stamped real stage must still apply.
    if (outcome === 'raw-only' && input.rawStatus !== null) {
      await this.ports.parcels.update(tx, parcel.id, rawOf(input));
      await this.ports.history.append(tx, rowOf(held, { status: null, at }, null));
      await this.ports.orders.copy(tx, parcel.codOrderId, rawCopyOf(input));
    }
    return outcome;
  }

  /** The carrier contradicts the end a member said, or agrees again (D5126): kept and shown, but nothing moves twice. */
  private async dispute(held: Held, at: Date): Promise<void> {
    const { tx, parcel, input } = held;
    const { status, source } = input;
    if (source !== 'carrier' || status === null || !TERMINAL_TRACKING_STATUSES.includes(status)) return;
    const agrees = status === parcel.trackingStatus;
    if (agrees ? parcel.disputedAt === null : !(await this.endedByMember(held))) return;
    await this.ports.history.append(tx, rowOf(held, { status, at }, null));
    await this.ports.parcels.update(tx, parcel.id, { disputedAt: agrees ? null : at });
  }

  private async endedByMember({ tx, parcel }: Held): Promise<boolean> {
    const end = await this.ports.recordedEnds.presentOf(tx, parcel);
    return end?.source === 'staff';
  }

  private async move(held: Held, { status, at }: ParcelEventJudgement): Promise<void> {
    const { tx, parcel, input } = held;
    // A parcel that moves is at the carrier, whatever was heard before, so it is polled again.
    const moved = { trackingStatus: status, lastEventAt: at, carrierDeletedAt: null } as const;
    await this.ports.parcels.update(tx, parcel.id, { ...moved, ...rawOf(input) });
    await this.ports.history.append(tx, rowOf(held, { status, at }, null));
    const endId = isParcelEnd(status) ? await this.ports.ends.record(tx, endOf(held, status, at)) : null;
    const copy: TrackedOrderCopy = { trackingStatus: status, trackingStatusSince: at, lateSince: null };
    if (status === 'delivered') copy.deliveredAt = at;
    if (status === 'returned') copy.returnedAt = at;
    if (status === 'lost') copy.lostAt = at;
    if (endId !== null) copy.endId = endId;
    await this.ports.orders.copy(tx, parcel.codOrderId, { ...copy, ...rawCopyOf(input) });
    if (isParcelEnd(status)) {
      await this.ports.orders.finish(tx, parcel, status, { source: input.source, actorId: input.actorId ?? null });
    }
    await this.ports.events.statusChanged(tx, {
      orderId: parcel.orderId,
      codOrderId: parcel.codOrderId,
      storeId: parcel.storeId,
      parcelId: parcel.id,
      from: parcel.trackingStatus ?? status,
      to: status,
      at: at.toISOString(),
      source: input.source,
      endId,
    });
    if (status === 'lost') await this.ports.activity.markedLost(tx, parcel);
  }
}
