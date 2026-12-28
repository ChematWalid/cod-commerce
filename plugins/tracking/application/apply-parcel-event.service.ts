import { randomUUID } from 'node:crypto';
import {
  isParcelEnd,
  judgeParcelEvent,
  type ParcelEventJudgement,
  type ParcelEventOutcome,
  type TenantScope,
  type TrackingStatus,
} from '@cod/shared';
import { LossOutsideItsOwnActionError } from '../domain/errors';
import { movesByHand } from '../domain/hand-moves';
import { lossRefusalOf } from '../domain/loss';
import type {
  MarkedLoss,
  OpenParcelActions,
  ParcelAccounts,
  ParcelEventInput,
  ParcelHistory,
  ScopedTransactions,
  TrackedOrders,
  TrackedParcel,
  TrackedParcels,
} from '../domain/ports/apply-parcel-event.port';
import type { ParcelEnds } from '../domain/ports/parcel-ends.port';
import type { ParcelEventSignals } from '../domain/ports/signals.port';
import { type HeardEvent, type Held, type ParcelMover, rawCopyOf, rawOf, rowOf } from './parcel-mover';
import type { WordAfterEnd } from './word-after-end';

/** What applying needs. */
export interface ApplyParcelEventPorts {
  readonly transactions: ScopedTransactions;
  readonly parcels: TrackedParcels;
  readonly accounts: ParcelAccounts;
  readonly actions: OpenParcelActions;
  readonly orders: Pick<TrackedOrders, 'lock' | 'copy' | 'statusOf'>;
  readonly history: ParcelHistory;
  readonly ends: Pick<ParcelEnds, 'correctedWithWord'>;
  readonly mover: Pick<ParcelMover, 'move'>;
  readonly afterEnd: Pick<WordAfterEnd, 'hear'>;
  readonly signals: ParcelEventSignals;
  readonly now: () => Date;
}

const refuseUnannouncedLoss = (status: TrackingStatus | null): void => {
  if (status === 'lost') throw new LossOutsideItsOwnActionError();
};

const hasEnded = ({ trackingStatus }: TrackedParcel): boolean => trackingStatus !== null && isParcelEnd(trackingStatus);

/** Whether the parcel already stands as the carrier says. A word mapped only since it was stored still moves one on its way. */
const isKnown = (parcel: TrackedParcel, { rawStatus, status }: HeardEvent): boolean =>
  rawStatus === parcel.rawStatus &&
  (status === null || status === parcel.trackingStatus || (rawStatus !== null && hasEnded(parcel)));

/** Whether the carrier says something new: a note, another word, or without a word another stage. */
const isNews = (parcel: TrackedParcel, { note, rawStatus, status }: HeardEvent): boolean => {
  if (note !== undefined) return true;
  return rawStatus === null ? status !== null && status !== parcel.trackingStatus : rawStatus !== parcel.rawStatus;
};

/** Why a parcel takes no event. While the dispatch worker has not committed, the caller's retry applies it. */
const closedAs = (state: string | undefined): ParcelEventOutcome => (state === 'dispatching' ? 'busy' : 'inactive');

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
      if (await this.repeatsCorrectedEnd(held)) return 'unchanged';
      return (await this.isNew(held)) ? this.judged(held) : 'duplicate';
    });
  }

  /** The word of an end that was corrected, dated no later than it or still the carrier's present one (D6133). */
  private async repeatsCorrectedEnd({ tx, parcel, input }: Held): Promise<boolean> {
    const { status, rawStatus, isCurrent, occurredAt, source } = input;
    if (source !== 'carrier' || status === null || !isParcelEnd(status) || hasEnded(parcel)) return false;
    if (rawStatus === null) return false;
    const corrected = await this.ports.ends.correctedWithWord(tx, parcel.id, rawStatus);
    if (corrected === null) return false;
    return occurredAt <= corrected.endedAt || (isCurrent === true && rawStatus === parcel.rawStatus);
  }

  /** Records the event's key; false when the parcel had it already. */
  private async isNew({ tx, parcel, input }: Held): Promise<boolean> {
    if (!(await this.ports.history.claim(tx, parcel, input.eventKey))) return false;
    // Whatever a carrier tells of a parcel, it has it: "no such parcel" is counted from the start again (D5524).
    if (input.source === 'carrier') {
      const reported = isNews(parcel, input) ? { lastReportedAt: this.ports.now() } : {};
      await this.ports.parcels.update(tx, parcel.id, { unknownChecks: 0, ...reported });
    }
    return true;
  }

  /** Why a member may not move the parcel, read under its lock; what the carrier reports always counts (D5215). */
  private async refusedToMember({ tx, parcel, input }: Held): Promise<ParcelEventOutcome | null> {
    if (input.source !== 'staff' || input.status === null) return null;
    // First: the move that ended it also cleared why a member might.
    if (hasEnded(parcel)) return 'after-terminal';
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
    { carrierAccountId, carrierDeletedAt, reopenedAt }: TrackedParcel,
    status: TrackingStatus,
  ): Promise<ParcelEventOutcome | null> {
    const carrier = await this.ports.accounts.of(tx, carrierAccountId);
    if (movesByHand(carrier, carrierDeletedAt, status)) return null;
    return reopenedAt !== null && isParcelEnd(status) ? null : 'not-manual';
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
    const moved = outcome === 'applied' || outcome === 'corrected';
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
    if (outcome === 'applied') await this.ports.mover.move(held, verdict);
    if (outcome === 'unchanged') {
      await this.ports.parcels.update(tx, parcel.id, { lastEventAt: at, reopenedAt: null, ...rawOf(input) });
      if (input.rawStatus !== null) await this.ports.orders.copy(tx, parcel.codOrderId, rawCopyOf(input));
    }
    if (outcome === 'after-terminal') return this.ports.afterEnd.hear(held, at);
    // An unmapped word never moves `lastEventAt`: an earlier-stamped real stage must still apply.
    if (outcome === 'raw-only' && input.rawStatus !== null) {
      await this.ports.parcels.update(tx, parcel.id, rawOf(input));
      await this.ports.history.append(tx, rowOf(held, { status: null, at }, null));
      await this.ports.orders.copy(tx, parcel.codOrderId, rawCopyOf(input));
    }
    return outcome;
  }
}
