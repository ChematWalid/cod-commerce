import type { IntakeHoldReason } from '@cod/shared';
import { isConnectionFault, isTransientFault } from '../domain/connection-fault';
import {
  IntakeDegradedError,
  SpoolEntryUnholdableError,
  SpoolScopeMismatchError,
  type SpoolUnholdableReason,
} from '../domain/errors';
import type { IntakeResult, VerifiedQuoteToken } from '../domain/intake';
import { newIntakeHoldOf } from '../domain/intake-hold-record';
import { holdableToken } from '../domain/intake-pricing';
import { intakeQuoteRequestOf } from '../domain/intake-request';
import type { ReplayGuardPort } from '../domain/ports/intake-effects.port';
import type { IntakePricingPort } from '../domain/ports/intake-pricing.port';
import type { IntakeSpoolPort, SpoolReplayLogger, SpoolStoreContextPort } from '../domain/ports/intake-spool.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { holdClaimRef } from '../domain/replay';
import { replayOf, replaySignalsOf, type SpoolEntry, type SpooledEntry } from '../domain/spool';
import {
  INTAKE_SPOOL_MAX_ATTEMPTS,
  INTAKE_SPOOL_REPLAY_BATCH,
  INTAKE_SPOOL_REPLAY_MAX_BATCHES,
} from '../domain/spool-constants';
import type { IntakeTransaction } from './intake-transaction';
import type { IntakeAcceptPort } from './intake-spool.service';

/** What the replay reads and writes through. */
export interface IntakeSpoolReplayPorts {
  readonly intake: IntakeAcceptPort;
  readonly pricing: IntakePricingPort;
  readonly placement: Pick<IntakeTransaction, 'hold'>;
  readonly replay: ReplayGuardPort;
  readonly spool: IntakeSpoolPort;
  readonly stores: SpoolStoreContextPort;
  readonly logger: SpoolReplayLogger;
}

/** One replay run: when it must stop, and the clock it reads between entries. */
export interface SpoolReplayRun {
  readonly deadline: Date;
  readonly clock: () => Date;
}

/** How a settled entry ended: placed or found claimed, held, or refused by the spam gate (nothing written). */
type Settled = 'replayed' | 'held' | 'refused';

/**
 * How one entry ended: settled, kept for a later run, kept without its attempt count or dead-letter move because
 * Valkey refused the write (#356), moved to the dead-letter stream, or Postgres still down (the run stops).
 */
type EntryOutcome = Settled | 'kept' | 'unrecorded' | 'dead' | 'stopped';

/** What one run did, per outcome; `stopped` is 1 when Postgres failed again and the run gave up. */
export type SpoolReplayReport = Record<EntryOutcome, number>;

/** The hold a refused replay writes (D3488): a 409 is a reprice mismatch, anything else a refusal. */
const REVIEW_REASON = { mismatch: 'SPOOL_REPRICE_MISMATCH', refused: 'SPOOL_REFUSED' } as const satisfies Record<
  string,
  IntakeHoldReason
>;

/** The dead-letter reason of an entry whose token cannot carry a hold, told apart for #358. */
const UNHOLDABLE_WHY: Readonly<Record<SpoolUnholdableReason, string>> = {
  unverified: 'its token does not verify',
  delivery_unresolved: 'its token does not say its delivery resolved (#358)',
};

const describe = (error: unknown): string => (error instanceof Error ? error.name : typeof error);
const isPostgresDown = (error: unknown): boolean => error instanceof IntakeDegradedError || isConnectionFault(error);

/**
 * The replay of the degraded-mode spool (D3424, D3488), oldest first, through the same intake as a live submit: each
 * token is verified at the instant it arrived, priced and checked against the buyer's history again, and held on the
 * screening it got at submit time. The quote-hash lock and claim re-check make a second run, or a run racing another,
 * place nothing twice. A 409 becomes an `intake_hold` with `SPOOL_REPRICE_MISMATCH`, a store that no longer takes
 * orders or a final failure one with `SPOOL_REFUSED`, both keeping the submit's own hold reasons: its buyer was told
 * it was received. Postgres down stops the run; Postgres busy (a lock or statement timeout, a deadlock, a serialization
 * failure) keeps the entry for the next run. A spam-gate refusal writes nothing (D3427). An entry is deleted only after
 * its order or hold committed; one that keeps failing, or cannot be read or held at all, moves to the dead-letter
 * stream.
 */
export class IntakeSpoolReplayService {
  constructor(private readonly ports: IntakeSpoolReplayPorts) {}

  /** Replays until the spool is empty, the deadline passes or Postgres fails again. */
  async replay(ctx: OperationContext, run: SpoolReplayRun): Promise<SpoolReplayReport> {
    const report: SpoolReplayReport = {
      replayed: 0,
      held: 0,
      refused: 0,
      kept: 0,
      unrecorded: 0,
      dead: 0,
      stopped: 0,
    };
    let after: string | null = null;
    for (let batch = 0; batch < INTAKE_SPOOL_REPLAY_MAX_BATCHES; batch += 1) {
      const entries = await this.ports.spool.oldest(INTAKE_SPOOL_REPLAY_BATCH, after);
      for (const spooled of entries) {
        if (run.clock() >= run.deadline) return report;
        const outcome = await this.replayOne(ctx, spooled);
        report[outcome] += 1;
        if (outcome === 'stopped') return report;
        after = spooled.streamId;
      }
      if (entries.length < INTAKE_SPOOL_REPLAY_BATCH) break;
    }
    return report;
  }

  private async replayOne(ctx: OperationContext, spooled: SpooledEntry): Promise<EntryOutcome> {
    const { entry } = spooled;
    if (entry === null) return this.bury(spooled, 'it cannot be read back');
    let settled: Settled;
    try {
      settled = await this.settle(ctx, spooled.streamId, entry);
    } catch (error: unknown) {
      if (isPostgresDown(error)) return 'stopped';
      if (error instanceof SpoolEntryUnholdableError) return this.bury(spooled, UNHOLDABLE_WHY[error.reason]);
      if (error instanceof SpoolScopeMismatchError) return this.bury(spooled, 'its business does not own its store');
      return this.retryLater(spooled, `it failed (${describe(error)}) for store ${entry.scope.storeId}`);
    }
    await this.removeSettled(spooled);
    return settled;
  }

  /** Places, holds or drops the entry as the intake answers it; a refusal other than the gate's is held for review. */
  private async settle(ctx: OperationContext, streamId: string, entry: SpoolEntry): Promise<Settled> {
    const storeCtx = await this.ports.stores.contextOf(entry.scope);
    if (storeCtx === null) return this.holdForReview(ctx, entry, REVIEW_REASON.refused);
    // The intake would refuse it and the entry would be deleted, yet its buyer was told it was received (#358).
    if (entry.holdReasons.length > 0) this.holdableToken(entry);
    let result: IntakeResult;
    try {
      result = await this.ports.intake.accept(
        storeCtx,
        entry.scope,
        entry.draft,
        replaySignalsOf(entry),
        replayOf(entry),
      );
    } catch (error: unknown) {
      // Down, or busy (a lock or statement timeout, a deadlock): the entry is retried, never held for review.
      if (isPostgresDown(error) || isTransientFault(error)) throw error;
      this.ports.logger.error(
        `The spool entry ${streamId} failed at replay (${describe(error)}) for store ${entry.scope.storeId}; it is held for review`,
      );
      return this.holdForReview(storeCtx, entry, REVIEW_REASON.refused);
    }
    return this.answered(storeCtx, streamId, entry, result);
  }

  private answered(ctx: OperationContext, streamId: string, entry: SpoolEntry, result: IntakeResult): Promise<Settled> {
    switch (result.kind) {
      case 'accepted':
      case 'used':
        return Promise.resolve('replayed');
      case 'held':
        return Promise.resolve('held');
      case 'refused':
        // The gate refused it (D3427): nothing is written, so no buyer data outlives the entry. A held entry whose token
        // cannot carry a hold never gets here: `settle` moves it to the dead-letter stream first (#358).
        this.ports.logger.warn(
          `The spool entry ${streamId} was refused by the spam gate for store ${entry.scope.storeId}`,
        );
        return Promise.resolve('refused');
      case 'mismatch':
        return this.holdForReview(ctx, entry, REVIEW_REASON.mismatch);
      case 'spooled':
        return this.holdForReview(ctx, entry, REVIEW_REASON.refused);
    }
  }

  /**
   * Holds the entry at its token's totals with `reason` and the submit's own hold reasons (D3488), under the same
   * quote-hash lock and claim re-check as any hold, so a concurrent claim wins and nothing is written twice.
   */
  private async holdForReview(ctx: OperationContext, entry: SpoolEntry, reason: IntakeHoldReason): Promise<'held'> {
    const { scope, draft, quoteHash, receivedAt } = entry;
    const hold = newIntakeHoldOf({
      scope,
      quoteHash,
      token: this.holdableToken(entry),
      draft,
      reasons: [...new Set([...entry.holdReasons, reason])].map((code) => ({ code })),
      device: null,
      signals: entry.signals,
      receivedAt,
    });
    const outcome = await this.ports.placement.hold(ctx, scope, hold);
    if (outcome.kind === 'held') await this.ports.replay.remember(quoteHash, holdClaimRef(outcome.holdId));
    return 'held';
  }

  /**
   * The entry's token at its arrival, when it can carry a hold's totals: it verifies, and it says its delivery resolved
   * (an unresolved delivery signs shipping 0, #358). @throws {@link SpoolEntryUnholdableError} otherwise.
   */
  private holdableToken({ scope, draft, receivedAt }: SpoolEntry): VerifiedQuoteToken {
    const verdict = this.ports.pricing.verifySignature({
      scope,
      token: draft.quoteToken,
      request: intakeQuoteRequestOf(draft),
      at: receivedAt,
    });
    if (!verdict.ok) throw new SpoolEntryUnholdableError('unverified');
    if (!holdableToken(verdict.token)) throw new SpoolEntryUnholdableError('delivery_unresolved');
    return verdict.token;
  }

  /** Deletes a settled entry; a failed delete is only logged, since the next run finds its claim and deletes it then. */
  private async removeSettled(spooled: SpooledEntry): Promise<void> {
    try {
      await this.ports.spool.remove(spooled);
    } catch (error: unknown) {
      this.ports.logger.error(
        `The spool entry ${spooled.streamId} is settled but its delete failed (${describe(error)}); the next run deletes it`,
      );
    }
  }

  /**
   * Counts a failed replay; after `INTAKE_SPOOL_MAX_ATTEMPTS` the entry moves to the dead-letter stream. A count Valkey
   * refuses (out of memory under `noeviction`, #356) leaves the entry in the spool, uncounted, and the run goes on.
   */
  private async retryLater(spooled: SpooledEntry, why: string): Promise<'kept' | 'dead' | 'unrecorded'> {
    let attempts: number;
    try {
      attempts = await this.ports.spool.failedAttempt(spooled.streamId);
    } catch (error: unknown) {
      return this.keepUnrecorded(spooled, 'its attempt count', error, why);
    }
    if (attempts >= INTAKE_SPOOL_MAX_ATTEMPTS) return this.bury(spooled, `${why}, ${String(attempts)} times`);
    this.ports.logger.warn(`The spool entry ${spooled.streamId} is kept for the next run: ${why}`);
    return 'kept';
  }

  /** Moves the entry to the dead-letter stream; a move Valkey refuses leaves it in the spool and the run goes on. */
  private async bury(spooled: SpooledEntry, why: string): Promise<'dead' | 'unrecorded'> {
    try {
      await this.ports.spool.deadLetter(spooled, why);
    } catch (error: unknown) {
      return this.keepUnrecorded(spooled, 'its dead-letter move', error, why);
    }
    this.ports.logger.error(`The spool entry ${spooled.streamId} moved to the dead-letter stream: ${why}`);
    return 'dead';
  }

  /**
   * Valkey refused a bookkeeping write (#356): the entry stays in the spool, nothing acknowledged, and the run moves on
   * to the next one, so one stuck entry never holds back the orders behind it. Nothing is placed twice: a later run
   * re-checks the claim in the tables before it writes anything.
   */
  private keepUnrecorded(spooled: SpooledEntry, what: string, error: unknown, why: string): 'unrecorded' {
    this.ports.logger.error(
      `The spool entry ${spooled.streamId} is kept unrecorded: Valkey refused ${what} (${describe(error)}) after ${why}`,
    );
    return 'unrecorded';
  }
}
