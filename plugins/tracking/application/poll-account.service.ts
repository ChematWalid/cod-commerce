import type { ParcelStatusEvent, TenantScope } from '@cod/shared';
import {
  backoffOf,
  endedLongAgo,
  nextCheckOf,
  pauseOf,
  POLL_BATCH_PARCELS,
  POLL_CALLS_PER_RUN,
  POLL_CLAIM_MS,
  POLL_FAILURES_PER_RUN,
  POLL_PARCELS_PER_RUN,
  POLL_UNKNOWN_ANSWERS,
  questionsOf,
  unknownCheckOf,
} from '../domain/poll-schedule';
import type { ScopedTransactions } from '../domain/ports/apply-parcel-event.port';
import type {
  PollAnswer,
  PolledAccount,
  PolledParcel,
  PolledParcels,
  PolledResult,
  PollMark,
  PollSignals,
  StatusSource,
} from '../domain/ports/poll.port';

/** What {@link PollAccountService} works with. */
export interface PollAccountPorts<Parcel extends PolledParcel> {
  readonly transactions: ScopedTransactions;
  readonly parcels: PolledParcels<Parcel>;
  readonly carrier: StatusSource<Parcel>;
  readonly events: {
    /** Applies the events of the account's own parcels, by tracking number; the others are dropped. */
    apply(scope: TenantScope, accountId: string, events: readonly ParcelStatusEvent[]): Promise<number>;
  };
  readonly signals: PollSignals;
  readonly now: () => Date;
  /** From 0 to 1. */
  readonly random: () => number;
}

/** One question to the carrier; its parcels were asked about in vain equally often. */
interface Question<Parcel> {
  readonly scope: TenantScope;
  readonly account: PolledAccount;
  readonly parcels: readonly Parcel[];
}

/**
 * The poll of one account (system-design §2.4): it takes the parcels that are due, asks the carrier for all of them at
 * once and hands what it says to the same service as webhooks. Every step may run twice: a parcel is taken for a while
 * only, and an event applies once.
 */
export class PollAccountService<Parcel extends PolledParcel> {
  constructor(private readonly ports: PollAccountPorts<Parcel>) {}

  /**
   * Checks what is due, up to a run's share; the rest waits for the next tick, so dispatches keep their part of the
   * account's rate. It stops when the account cannot be asked, or after a few questions in vain.
   */
  async run(scope: TenantScope, account: PolledAccount): Promise<void> {
    const size = Math.min(this.ports.carrier.batchOf(account.system) ?? POLL_BATCH_PARCELS, POLL_BATCH_PARCELS);
    let callsLeft = POLL_CALLS_PER_RUN;
    let failuresLeft = POLL_FAILURES_PER_RUN;
    for (let taken = 0; taken < POLL_PARCELS_PER_RUN; taken += size) {
      const { due, count } = await this.claim(scope, account.accountId, size);
      for (const parcels of questionsOf(due, size)) {
        const kind = await this.ports.signals.polling(() => this.check({ scope, account, parcels }));
        callsLeft -= 1;
        if (kind === 'failed') failuresLeft -= 1;
        const isOver = kind === 'paused' || kind === 'skipped' || callsLeft === 0 || failuresLeft === 0;
        // Parcels taken and not asked about are due again when the time they were taken for ends.
        if (isOver) return;
      }
      if (count < size) return;
    }
  }

  /** Takes `count` parcels; those that ended long ago are not asked about again, now or later. */
  private claim(
    scope: TenantScope,
    accountId: string,
    limit: number,
  ): Promise<{ readonly due: readonly Parcel[]; readonly count: number }> {
    const now = this.ports.now();
    const { parcels } = this.ports;
    return this.ports.transactions.run(scope, async (tx) => {
      const until = new Date(now.getTime() + POLL_CLAIM_MS);
      const taken = await parcels.claimDue(tx, accountId, { now, until, limit });
      const over = taken.filter((parcel) => endedLongAgo(parcel, now));
      if (over.length > 0) {
        await parcels.updateAll(
          tx,
          over.map(({ id }) => id),
          { checksStoppedAt: now },
        );
      }
      return { due: taken.filter((parcel) => !over.includes(parcel)), count: taken.length };
    });
  }

  private async check(question: Question<Parcel>): Promise<PollAnswer['kind']> {
    const { scope, account, parcels } = question;
    const answer = await this.ports.carrier.ask(scope, account.accountId, parcels);
    this.ports.signals.asked({ account, result: answer.kind, why: 'why' in answer ? answer.why : 'none' });
    if (answer.kind !== 'answered') {
      const mark = this.unasked(parcels[0]?.failedChecks ?? 0, answer);
      await this.ports.parcels.updateAll(
        scope,
        parcels.map(({ id }) => id),
        mark,
      );
      return answer.kind;
    }
    for (const parcel of parcels) {
      const events = answer.events.filter(({ trackingNumber }) => trackingNumber === parcel.trackingNumber);
      await this.settle(question, parcel, events);
    }
    return answer.kind;
  }

  /** Only a question asked in vain counts against the parcel. */
  private unasked(failedChecks: number, answer: Exclude<PollAnswer, { kind: 'answered' }>): PollMark {
    const [now, random] = [this.ports.now(), this.ports.random()];
    if (answer.kind === 'paused') return { nextCheckAt: pauseOf(answer.seconds, now, random) };
    return answer.kind === 'skipped' ? { nextCheckAt: now } : this.failedMark(failedChecks);
  }

  private failedMark(failedChecks: number): PollMark {
    const failed = failedChecks + 1;
    return { nextCheckAt: backoffOf(failed, this.ports.now(), this.ports.random()), failedChecks: failed };
  }

  /** What the carrier said of one parcel; a fault of ours leaves it for later and the other parcels go on. */
  private async settle(
    { scope, account }: Question<Parcel>,
    parcel: Parcel,
    events: readonly ParcelStatusEvent[],
  ): Promise<void> {
    const { parcels, signals } = this.ports;
    let result: PolledResult = 'missing';
    let mark = this.failedMark(parcel.failedChecks);
    try {
      if (events.length > 0) {
        await this.ports.events.apply(scope, account.accountId, events);
        const [now] = await parcels.byIds(scope, [parcel.id]);
        ({ result, mark } = this.answeredMark(parcel, now ?? parcel, events));
      }
    } catch (error: unknown) {
      result = 'failed';
      signals.faulted({ account, parcelId: parcel.id, error: error instanceof Error ? error.name : typeof error });
    }
    await parcels.update(scope, parcel.id, mark);
    signals.checked(account.system, result);
  }

  private answeredMark(
    before: Parcel,
    { trackingStatus, unknownChecks: countedNow }: Parcel,
    events: readonly ParcelStatusEvent[],
  ): { result: PolledResult; mark: PollMark } {
    const now = this.ports.now();
    const isUnknown = events.some((event) => event.isUnknown === true);
    // The smaller count: news of the parcel may have come while the carrier was asked.
    const unknownChecks = isUnknown ? Math.min(before.unknownChecks, countedNow) + 1 : 0;
    const answered = { lastCheckedAt: now, failedChecks: 0, unknownChecks };
    if (unknownChecks >= POLL_UNKNOWN_ANSWERS || events.some(({ isGone }) => isGone === true)) {
      return { result: 'gone', mark: { ...answered, nextCheckAt: null, carrierDeletedAt: now } };
    }
    if (isUnknown) {
      return { result: 'unknown', mark: { ...answered, nextCheckAt: unknownCheckOf(now, this.ports.random()) } };
    }
    const mark = { ...answered, nextCheckAt: nextCheckOf(trackingStatus, now, this.ports.random()) };
    return { result: trackingStatus === before.trackingStatus ? 'same' : 'moved', mark };
  }
}
