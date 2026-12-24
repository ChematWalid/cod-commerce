import { quietly } from '@cod/shared';
import { context, type Histogram, metrics, type Span, SpanStatusCode, trace } from '@opentelemetry/api';
import type { IntakeServicePorts } from '../application/intake.service';
import {
  INTAKE_PHASE_BUCKETS_S,
  INTAKE_PHASE_DURATION_METRIC,
  type IntakePhase,
  MS_PER_SECOND,
  PLATFORM_METER_NAME,
} from '../domain/constants';

/** One submit phase's span and duration (issue 553). A failing recorder never runs `work` twice nor changes its answer. */
class IntakePhaseSignals {
  private histogram: Histogram | undefined;

  async run<T>(phase: IntakePhase, work: () => Promise<T>): Promise<T> {
    const started = performance.now();
    const { span } = this.start(phase);
    try {
      return await (span === undefined ? work() : context.with(trace.setSpan(context.active(), span), work));
    } catch (error: unknown) {
      quietly(() => span?.setStatus({ code: SpanStatusCode.ERROR }));
      throw error;
    } finally {
      quietly(() => span?.end());
      this.record(phase, (performance.now() - started) / MS_PER_SECOND);
    }
  }

  private start(phase: IntakePhase): { span?: Span } {
    const started: { span?: Span } = {};
    quietly(() => {
      started.span = trace.getTracer(PLATFORM_METER_NAME).startSpan(`order_intake.${phase}`);
    });
    return started;
  }

  private record(phase: IntakePhase, seconds: number): void {
    quietly(() => {
      this.histogram ??= metrics.getMeter(PLATFORM_METER_NAME).createHistogram(INTAKE_PHASE_DURATION_METRIC, {
        description: 'One phase of an order submit or of its spool replay',
        unit: 's',
        advice: { explicitBucketBoundaries: INTAKE_PHASE_BUCKETS_S },
      });
      this.histogram.record(seconds, { phase });
    });
  }
}

/**
 * The intake's ports with the phases of ADR 0015 measured around them, so the money path itself is untouched. `quote`
 * is one engine quote: a submit makes two at once. `place` is the order's transaction, stock-row lock wait included.
 */
export function withPhaseSignals(ports: IntakeServicePorts): IntakeServicePorts {
  const { pricing, orders, gate, placement } = ports;
  const phases = new IntakePhaseSignals();
  return {
    ...ports,
    pricing: {
      verify: (...args) => phases.run('verify_token', () => pricing.verify(...args)),
      verifySignature: (check) => pricing.verifySignature(check),
      quote: (...args) => phases.run('quote', () => pricing.quote(...args)),
    },
    orders: {
      findClaim: (...args) => orders.findClaim(...args),
      buyerSnapshot: (...args) => phases.run('buyer_snapshot', () => orders.buyerSnapshot(...args)),
      insertOrder: (...args) => orders.insertOrder(...args),
      bumpCounter: (...args) => orders.bumpCounter(...args),
    },
    gate: { evaluate: (...args) => phases.run('gate', () => gate.evaluate(...args)) },
    placement: {
      place: (...args) => phases.run('place', () => placement.place(...args)),
      hold: (...args) => placement.hold(...args),
    },
  };
}
