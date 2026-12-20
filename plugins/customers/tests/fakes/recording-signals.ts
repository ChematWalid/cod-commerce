import type { Attributes, Meter, Span, Tracer } from '@opentelemetry/api';
import { OtelCustomersSignals } from '../../infrastructure/customers-signals';

/** One value added to a counter. */
export interface Recorded {
  readonly name: string;
  readonly value: number;
  readonly attributes: Attributes;
}

/** A finished span: its name and whether it was marked failed. */
export interface RecordedSpan {
  readonly name: string;
  readonly failed: boolean;
}

/** A tracer whose spans only note their name and status into `spans`. */
function recordingTracer(spans: RecordedSpan[]): Tracer {
  const startActiveSpan = (name: string, work: (span: Span) => unknown): unknown => {
    let failed = false;
    const span = {
      setStatus: () => {
        failed = true;
        return span;
      },
      end: () => {
        spans.push({ name, failed });
      },
    } as unknown as Span;
    return work(span);
  };
  return { startActiveSpan } as unknown as Tracer;
}

/** The real {@link OtelCustomersSignals} on an in-memory meter and tracer; `recorded` keeps every value in order. */
export function recordingSignals(): { signals: OtelCustomersSignals; recorded: Recorded[]; spans: RecordedSpan[] } {
  const recorded: Recorded[] = [];
  const spans: RecordedSpan[] = [];
  const createCounter = (name: string) => ({
    add: (value: number, attributes: Attributes = {}): void => {
      recorded.push({ name, value, attributes });
    },
  });
  const meter = { createCounter } as unknown as Meter;
  return {
    signals: new OtelCustomersSignals(
      () => meter,
      () => recordingTracer(spans),
    ),
    recorded,
    spans,
  };
}

/** The real {@link OtelCustomersSignals} on a meter whose every `add` throws. */
export function failingSignals(): OtelCustomersSignals {
  const createCounter = () => ({
    add: (): void => {
      throw new RangeError('meter down');
    },
  });
  return new OtelCustomersSignals(
    () => ({ createCounter }) as unknown as Meter,
    () => recordingTracer([]),
  );
}

/** The counter values of `name`, as `[labels, value]` pairs. */
export const countsOf = (recorded: readonly Recorded[], name: string): [Attributes, number][] =>
  recorded.filter((entry) => entry.name === name).map(({ attributes, value }) => [attributes, value]);
