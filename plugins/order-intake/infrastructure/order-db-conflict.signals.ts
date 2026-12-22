import {
  ORDER_DB_CONFLICT_DESCRIPTION,
  ORDER_DB_CONFLICT_EVENT,
  ORDER_DB_CONFLICT_METRIC,
  ORDER_DB_CONFLICT_OUTCOMES,
  type OrderDbConflictLabels,
  type OrderDbConflictOutcome,
} from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { PLATFORM_METER_NAME } from '../domain/constants';

const LOG_CONTEXT = 'OrderIntakeSignals';
const labelsOf = (outcome: OrderDbConflictOutcome): OrderDbConflictLabels => ({ flow: 'checkout', outcome });

/** Counts and logs the intake transactions Postgres aborted on a lock conflict (#607), taken on first use (D3418). */
@Injectable()
export class OrderDbConflictSignals implements OnApplicationBootstrap {
  private counter: Counter | undefined;

  /** One conflict of SQLSTATE `code`; the line holds no message, which may quote a buyer's values. */
  conflicted(outcome: OrderDbConflictOutcome, code: string): void {
    const labels = labelsOf(outcome);
    Logger.warn(JSON.stringify({ event: ORDER_DB_CONFLICT_EVENT, ...labels, code }), LOG_CONTEXT);
    this.add(1, labels);
  }

  /** Starts each outcome at 0, so the first conflict has an `increase()`. */
  onApplicationBootstrap(): void {
    for (const outcome of ORDER_DB_CONFLICT_OUTCOMES) this.add(0, labelsOf(outcome));
  }

  /** A meter fault must not cost the buyer the retry: it is logged by its class. */
  private add(value: number, labels: OrderDbConflictLabels): void {
    try {
      this.counter ??= metrics
        .getMeter(PLATFORM_METER_NAME)
        .createCounter(ORDER_DB_CONFLICT_METRIC, { description: ORDER_DB_CONFLICT_DESCRIPTION });
      this.counter.add(value, labels);
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.warn(JSON.stringify({ event: 'order_intake.signals.failed', errorClass }), LOG_CONTEXT);
    }
  }
}
