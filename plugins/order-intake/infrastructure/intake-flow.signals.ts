import { QUOTE_TOKEN_VERIFICATIONS_METRIC, QUOTE_VERIFY_FAILURES, type QuoteVerifySurface, quietly } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { INTAKE_FLOW_METRICS as M, PLATFORM_METER_NAME } from '../domain/constants';
import {
  ABANDONED_SEND_OUTCOMES,
  type AbandonedSendOutcome,
  type IntakeFlowMeter,
  SPOOL_REPLAY_OUTCOMES,
  type SpoolReplayOutcome,
  type TokenCheckResult,
  VISITOR_FLUSH_OUTCOMES,
  type VisitorFlushOutcome,
} from '../domain/ports/intake-flow-meter.port';

const SURFACE: QuoteVerifySurface = 'intake';

interface Counters {
  readonly tokens: Counter;
  readonly replays: Counter;
  readonly abandoned: Counter;
  readonly visitors: Counter;
}

/** {@link IntakeFlowMeter} on the platform meter; every series starts at 0 so its first event has an `increase()`. */
@Injectable()
export class OtelIntakeFlowMeter implements IntakeFlowMeter, OnApplicationBootstrap {
  private counters: Counters | undefined;

  onApplicationBootstrap(): void {
    quietly(() => {
      const { tokens, replays, abandoned, visitors } = this.instruments();
      for (const result of ['ok', ...QUOTE_VERIFY_FAILURES]) tokens.add(0, { surface: SURFACE, result });
      for (const outcome of SPOOL_REPLAY_OUTCOMES) replays.add(0, { outcome });
      for (const outcome of ABANDONED_SEND_OUTCOMES) abandoned.add(0, { outcome });
      for (const outcome of VISITOR_FLUSH_OUTCOMES) visitors.add(0, { outcome });
    });
  }

  tokenChecked(result: TokenCheckResult): void {
    quietly(() => {
      this.instruments().tokens.add(1, { surface: SURFACE, result });
    });
  }

  spoolReplayed(outcome: SpoolReplayOutcome): void {
    quietly(() => {
      this.instruments().replays.add(1, { outcome });
    });
  }

  abandonedSent(outcome: AbandonedSendOutcome): void {
    quietly(() => {
      this.instruments().abandoned.add(1, { outcome });
    });
  }

  visitorsFlushed(outcome: VisitorFlushOutcome, count: number): void {
    quietly(() => {
      this.instruments().visitors.add(count, { outcome });
    });
  }

  private instruments(): Counters {
    const meter = metrics.getMeter(PLATFORM_METER_NAME);
    this.counters ??= {
      tokens: meter.createCounter(QUOTE_TOKEN_VERIFICATIONS_METRIC, {
        description: 'Quote token checks by surface and result',
      }),
      replays: meter.createCounter(M.spoolReplays, {
        description: 'Spool entries by how a replay run ended with them',
      }),
      abandoned: meter.createCounter(M.abandonedSends, { description: 'Abandoned checkout sends by outcome' }),
      visitors: meter.createCounter(M.visitorFlushes, { description: 'Buffered visits by what the flush did' }),
    };
    return this.counters;
  }
}
