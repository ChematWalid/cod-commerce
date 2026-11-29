import { isConnectionFault } from '../domain/connection-fault';
import { IntakeDegradedError, SpoolEntryUnholdableError } from '../domain/errors';
import type { IntakeResult } from '../domain/intake';
import { newIntakeHoldOf } from '../domain/intake-hold-record';
import { intakeQuoteRequestOf } from '../domain/intake-request';
import type { ReplayGuardPort } from '../domain/ports/intake-effects.port';
import type { IntakePricingPort } from '../domain/ports/intake-pricing.port';
import type { IntakeSpoolPort, SpoolReplayLogger, SpoolStoreContextPort } from '../domain/ports/intake-spool.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { holdClaimRef } from '../domain/replay';
import { replayOf, replaySignalsOf, type SpoolEntry, type SpooledEntry } from '../domain/spool';
import { INTAKE_SPOOL_REPLAY_BATCH, INTAKE_SPOOL_REPLAY_MAX_BATCHES } from '../domain/spool-constants';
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

/** How one entry ended: placed or already claimed, held, kept for a person to look at, or Postgres still down. */
type EntryOutcome = 'replayed' | 'held' | 'kept' | 'stopped';

/** What one run did, per outcome; `stopped` is 1 when Postgres failed again and the run gave up. */
export type SpoolReplayReport = Record<EntryOutcome, number>;

/** What a settled entry counts as: the intake placed it, held it, or found it claimed already. */
const SETTLED: Readonly<Record<IntakeResult['kind'], 'replayed' | 'held' | 'mismatch'>> = {
  accepted: 'replayed',
  used: 'replayed',
  held: 'held',
  mismatch: 'mismatch',
  refused: 'mismatch',
  spooled: 'mismatch',
};

const describe = (error: unknown): string => (error instanceof Error ? error.name : typeof error);
const isPostgresDown = (error: unknown): boolean => error instanceof IntakeDegradedError || isConnectionFault(error);

/**
 * The replay of the degraded-mode spool (D3424), oldest first, through the same intake as a live submit: each token
 * is verified at the instant it arrived, priced and checked against the buyer's history again, and held on the
 * screening it got at submit time. The quote-hash lock and claim re-check make a second run, or a run racing another,
 * place nothing twice. An entry the intake would not place or hold becomes an `intake_hold` with
 * `SPOOL_REPRICE_MISMATCH`: its buyer was told it was received. An entry is deleted only after its order or hold
 * committed; one that can be neither is kept and logged, and the run goes on past it.
 */
export class IntakeSpoolReplayService {
  constructor(private readonly ports: IntakeSpoolReplayPorts) {}

  /** Replays until the spool is empty, the deadline passes or Postgres fails again. */
  async replay(ctx: OperationContext, run: SpoolReplayRun): Promise<SpoolReplayReport> {
    const report: SpoolReplayReport = { replayed: 0, held: 0, kept: 0, stopped: 0 };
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

  private async replayOne(ctx: OperationContext, { streamId, entry }: SpooledEntry): Promise<EntryOutcome> {
    if (entry === null) return this.keep(streamId, 'it cannot be read back');
    try {
      const outcome = await this.settle(ctx, entry);
      await this.ports.spool.remove([streamId]);
      return outcome;
    } catch (error: unknown) {
      if (isPostgresDown(error)) return 'stopped';
      return this.keep(streamId, `it failed (${describe(error)}) for store ${entry.scope.storeId}`);
    }
  }

  /** Places or holds the entry; anything the intake would not place or hold is held for review. */
  private async settle(ctx: OperationContext, entry: SpoolEntry): Promise<'replayed' | 'held'> {
    const storeCtx = await this.ports.stores.contextOf(entry.scope);
    if (storeCtx === null) return this.holdForReview(ctx, entry);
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
      if (isPostgresDown(error)) throw error;
      this.ports.logger.error(
        `A spooled intake failed at replay (${describe(error)}) for store ${entry.scope.storeId}; it is held for review`,
      );
      return this.holdForReview(storeCtx, entry);
    }
    const settled = SETTLED[result.kind];
    return settled === 'mismatch' ? this.holdForReview(storeCtx, entry) : settled;
  }

  /**
   * Holds the entry with `SPOOL_REPRICE_MISMATCH` at its token's totals (D3424), under the same quote-hash lock and claim
   * re-check as any hold, so a concurrent claim wins and nothing is written twice.
   */
  private async holdForReview(ctx: OperationContext, entry: SpoolEntry): Promise<'held'> {
    const { scope, draft, quoteHash, receivedAt } = entry;
    const verdict = this.ports.pricing.verifySignature({
      scope,
      token: draft.quoteToken,
      request: intakeQuoteRequestOf(draft),
      at: receivedAt,
    });
    if (!verdict.ok) throw new SpoolEntryUnholdableError();
    const hold = newIntakeHoldOf({
      scope,
      quoteHash,
      token: verdict.token,
      draft,
      reasons: ['SPOOL_REPRICE_MISMATCH'],
      signals: entry.signals,
      receivedAt,
    });
    const outcome = await this.ports.placement.hold(ctx, scope, hold);
    if (outcome.kind === 'held') await this.ports.replay.remember(quoteHash, holdClaimRef(outcome.holdId));
    return 'held';
  }

  private keep(streamId: string, why: string): 'kept' {
    this.ports.logger.error(`The spool entry ${streamId} is kept: ${why}`);
    return 'kept';
  }
}
