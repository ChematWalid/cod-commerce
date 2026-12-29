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
import type { HeardOfParcel, ParcelEnds } from '../domain/ports/parcel-ends.port';
import type { ParcelEventSignals } from '../domain/ports/signals.port';
import {
  type HeardEvent,
  type Held,
  newWordOf,
  NO_LONGER_REOPENED,
  type ParcelMover,
  rawCopyOf,
  rawOf,
  rowOf,
} from './parcel-mover';
import type { WordAfterEnd } from './word-after-end';

/** What applying needs. */
export interface ApplyParcelEventPorts {
  readonly transactions: ScopedTransactions;
  readonly parcels: TrackedParcels;
  readonly accounts: ParcelAccounts;
  readonly actions: OpenParcelActions;
  readonly orders: Pick<TrackedOrders, 'lockWithOriginals' | 'copy' | 'statusOf'>;
  readonly history: ParcelHistory & Pick<HeardOfParcel, 'lastSaidAt'>;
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

const isKnown = (parcel: TrackedParcel, { rawStatus, status }: HeardEvent): boolean =>
  rawStatus === parcel.rawStatus &&
  (status === null || status === parcel.trackingStatus || (rawStatus !== null && hasEnded(parcel)));

const saysAnother = (parcel: TrackedParcel, { note, rawStatus, status }: HeardEvent): boolean => {
  if (note !== undefined) return true;
  return rawStatus === null ? status !== null && status !== parcel.trackingStatus : rawStatus !== parcel.rawStatus;
};

type Repeat = 'known' | 'again';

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
      await this.ports.orders.lockWithOriginals(tx, [found]);
      const parcel = await this.ports.parcels.lock(tx, input.parcelId);
      if (parcel?.state !== 'dispatched') return closedAs(parcel?.state);
      const held = { tx, parcel, input };
      return (await this.refusedToMember(held)) ?? this.underLock(held);
    });
  }

  private async underLock(held: Held): Promise<ParcelEventOutcome> {
    const { parcel, input } = held;
    if (input.isCurrent === true && isKnown(parcel, input)) return 'unchanged';
    const repeat = await this.repeatOfCorrectedEnd(held);
    if (repeat === 'known') return 'unchanged';
    if (!(await this.isNew(held))) return 'duplicate';
    return repeat === 'again' ? this.doubted(held) : this.judged(held);
  }

  private async repeatOfCorrectedEnd({ tx, parcel, input }: Held): Promise<Repeat | null> {
    const { status, rawStatus, isCurrent, occurredAt, source } = input;
    if (source !== 'carrier' || status === null || !isParcelEnd(status) || hasEnded(parcel)) return null;
    if (rawStatus === null) return null;
    const corrected = await this.ports.ends.correctedWithWord(tx, parcel.id, rawStatus);
    if (corrected === null) return null;
    if (occurredAt <= corrected.endedAt) return 'known';
    if (rawStatus !== parcel.rawStatus) return null;
    return isCurrent === true ? 'known' : 'again';
  }

  private async doubted(held: Held): Promise<ParcelEventOutcome> {
    const { tx, parcel, input } = held;
    const now = this.ports.now();
    const at = input.occurredAt > now ? now : input.occurredAt;
    const noted = await this.noteOf(held, at);
    if (parcel.disputedAt === null) {
      await this.ports.history.append(tx, rowOf(held, { status: input.status, at }, null));
      await this.ports.parcels.update(tx, parcel.id, { disputedAt: at });
    }
    return noted ? 'note-only' : 'unchanged';
  }

  private async isLate({ tx, parcel, input }: Held): Promise<boolean> {
    const saidAt = await this.ports.history.lastSaidAt(tx, parcel.id);
    return saidAt !== null && input.occurredAt < saidAt;
  }

  /** Records the event's key; false when the parcel had it already. */
  private async isNew(held: Held): Promise<boolean> {
    const { tx, parcel, input } = held;
    if (!(await this.ports.history.claim(tx, parcel, input.eventKey))) return false;
    // Whatever a carrier tells of a parcel, it has it: "no such parcel" is counted from the start again (D5524).
    if (input.source === 'carrier') {
      const isNews = saysAnother(parcel, input) && !(await this.isLate(held));
      const reported = isNews ? { lastReportedAt: this.ports.now() } : {};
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
    parcel: TrackedParcel,
    status: TrackingStatus,
  ): Promise<ParcelEventOutcome | null> {
    const carrier = await this.ports.accounts.of(tx, parcel.carrierAccountId);
    if (movesByHand(carrier, parcel, status)) return null;
    return parcel.reopenedAt !== null && isParcelEnd(status) ? null : 'not-manual';
  }

  private async judged(held: Held): Promise<ParcelEventOutcome> {
    const { trackingStatus } = held.parcel;
    const { onlyFrom } = held.input;
    if (trackingStatus === null) return 'inactive';
    if (onlyFrom !== undefined && onlyFrom !== trackingStatus) return 'unchanged';
    const verdict = await this.verdictOn(held, trackingStatus);
    const noted = await this.noteOf(held, verdict.at);
    const outcome = await this.enact(held, verdict);
    const moved = outcome === 'applied' || outcome === 'corrected';
    return noted && !moved ? 'note-only' : outcome;
  }

  private async verdictOn(held: Held, status: TrackingStatus): Promise<ParcelEventJudgement> {
    const { parcel, input } = held;
    const current = { status, lastEventAt: parcel.lastEventAt ?? new Date(0) };
    // `onlyFrom` already guards a newer stage, so the same stage heard again must not make the event stale.
    const isRepeated = input.onlyFrom !== undefined && input.occurredAt < current.lastEventAt;
    const event = isRepeated ? { ...input, occurredAt: current.lastEventAt } : input;
    const verdict = judgeParcelEvent(current, event, this.ports.now());
    return (await this.isBeforeVoidedEnd(held)) ? { ...verdict, outcome: 'stale' } : verdict;
  }

  private async isBeforeVoidedEnd(held: Held): Promise<boolean> {
    const { parcel, input } = held;
    if (parcel.reopenedAt === null || input.source !== 'carrier') return false;
    if (input.status !== null && isParcelEnd(input.status)) return false;
    return this.isLate(held);
  }

  /** A courier's note is kept whatever the event does to the stage. */
  private async noteOf(held: Held, at: Date): Promise<boolean> {
    const { tx, parcel, input } = held;
    if (input.note === undefined) return false;
    await this.ports.history.append(tx, rowOf(held, { status: input.status, at }, input.note));
    await this.ports.orders.copy(tx, parcel.codOrderId, { hasCourierNotes: true });
    return true;
  }

  private async enact(heard: Held, verdict: ParcelEventJudgement): Promise<ParcelEventOutcome> {
    const { tx, parcel, input } = heard;
    const { outcome, at } = verdict;
    const held = { ...heard, isOldWord: input.source === 'carrier' && (await this.isLate(heard)) };
    const isNewWord = newWordOf(held) !== null;
    if (outcome === 'applied') await this.ports.mover.move(held, verdict);
    if (outcome === 'unchanged') {
      await this.ports.parcels.update(tx, parcel.id, { lastEventAt: at, ...NO_LONGER_REOPENED, ...rawOf(held) });
      if (isNewWord) await this.ports.orders.copy(tx, parcel.codOrderId, rawCopyOf(held));
    }
    if (outcome === 'after-terminal') return this.ports.afterEnd.hear(held, at);
    // An unmapped word never moves `lastEventAt`: an earlier-stamped real stage must still apply.
    if (outcome === 'raw-only' && input.rawStatus !== null) {
      await this.ports.history.append(tx, rowOf(held, { status: null, at }, null));
      if (!isNewWord) return outcome;
      await this.ports.parcels.update(tx, parcel.id, rawOf(held));
      await this.ports.orders.copy(tx, parcel.codOrderId, rawCopyOf(held));
    }
    return outcome;
  }
}
