import { DomainError, quietly, type StockSheetResult } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type Counter, type Histogram, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import {
  INVENTORY_METER_NAME,
  INVENTORY_METRICS,
  INVENTORY_SPANS,
  SHEET_DURATION_BUCKETS_S,
} from '../domain/constants';
import type { ConfirmedSheet, SheetTelemetry } from '../domain/ports/sheet-telemetry.port';
import { traced } from './traced';

const LOG_CONTEXT = 'Inventory';

type SheetStep = 'preview' | 'confirm';
type StepOutcome = 'ok' | 'refused' | 'failed';

@Injectable()
export class SheetSignals implements SheetTelemetry {
  private rows: Counter | undefined;
  private duration: Histogram | undefined;

  previewing<T>(work: () => Promise<T>): Promise<T> {
    return this.timed('preview', work);
  }

  async confirming(sheet: ConfirmedSheet, work: () => Promise<StockSheetResult>): Promise<StockSheetResult> {
    const result = await this.timed('confirm', work);
    const { appliedCount: applied, unchangedCount: unchanged, leftCount: left, problems } = result;
    const counts = { applied, unchanged, refused: problems.length };
    this.countRows(counts);
    Logger.info(JSON.stringify({ event: 'inventory.sheet_applied', ...sheet, ...counts, left }), LOG_CONTEXT);
    return result;
  }

  private async timed<T>(step: SheetStep, work: () => Promise<T>): Promise<T> {
    const startedAt = performance.now();
    try {
      const done = await traced(INVENTORY_SPANS.sheet, work);
      this.time(step, 'ok', startedAt);
      return done;
    } catch (error: unknown) {
      this.time(step, error instanceof DomainError ? 'refused' : 'failed', startedAt);
      throw error;
    }
  }

  private time(step: SheetStep, outcome: StepOutcome, startedAt: number): void {
    quietly(() => {
      this.duration ??= metrics.getMeter(INVENTORY_METER_NAME).createHistogram(INVENTORY_METRICS.sheetDuration, {
        description: 'One preview or one confirmed part of a stock sheet, by outcome',
        unit: 's',
        advice: { explicitBucketBoundaries: SHEET_DURATION_BUCKETS_S },
      });
      this.duration.record((performance.now() - startedAt) / 1000, { step, outcome });
    });
  }

  private countRows(counts: Readonly<Record<string, number>>): void {
    quietly(() => {
      this.rows ??= metrics
        .getMeter(INVENTORY_METER_NAME)
        .createCounter(INVENTORY_METRICS.sheetRows, { description: 'Rows of confirmed stock sheets, by outcome' });
      for (const [outcome, count] of Object.entries(counts)) this.rows.add(count, { outcome });
    });
  }
}
