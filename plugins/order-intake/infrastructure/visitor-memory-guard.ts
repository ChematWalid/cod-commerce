import { Logger } from '@vendure/core';
import { memoryRatioOf, shedsVisitors } from '../domain/valkey-memory';
import { VISITOR_MEMORY_CHECK_INTERVAL_MS } from '../domain/visitor-constants';
import type { VisitorValkey } from './visitor-valkey';

const LOG_CONTEXT = 'OrderIntakeVisitors';

/**
 * Whether Valkey is too full for visitor writes (#356): `INFO memory` is read at most once per
 * `VISITOR_MEMORY_CHECK_INTERVAL_MS` (concurrent hits share the read) and its ratio kept between reads. A read that
 * fails keeps the last reading: Valkey down drops the write anyway, so the guard has nothing to add.
 */
export class VisitorMemoryGuard {
  private ratio: number | null = null;
  private checkedAt = Number.NEGATIVE_INFINITY;
  private reading: Promise<void> | null = null;

  constructor(private readonly valkey: Pick<VisitorValkey, 'infoMemory'>) {}

  /** Whether a hit arriving at `atMs` must be dropped to leave Valkey's memory to the spool and the queues. */
  async isOver(atMs: number): Promise<boolean> {
    if (atMs - this.checkedAt >= VISITOR_MEMORY_CHECK_INTERVAL_MS) {
      this.checkedAt = atMs;
      this.reading ??= this.read().finally(() => {
        this.reading = null;
      });
    }
    if (this.reading !== null) await this.reading;
    return shedsVisitors(this.ratio);
  }

  private async read(): Promise<void> {
    try {
      this.ratio = memoryRatioOf(await this.valkey.infoMemory());
    } catch (error: unknown) {
      const kind = error instanceof Error ? error.name : typeof error;
      Logger.debug(
        `The visitor memory guard could not read INFO memory (${kind}); it keeps its last reading`,
        LOG_CONTEXT,
      );
    }
  }
}
