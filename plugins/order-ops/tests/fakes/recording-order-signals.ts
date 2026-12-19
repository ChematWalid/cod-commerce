import type { Attributes, Meter } from '@opentelemetry/api';
import { OtelOrderOpsSignals } from '../../infrastructure/metrics/otel-order-ops-signals';

/** One value added to a counter or recorded on a histogram. */
export interface Recorded {
  readonly name: string;
  readonly value: number;
  readonly attributes: Attributes;
}

/** The real {@link OtelOrderOpsSignals} on an in-memory meter; `recorded` keeps every value in order. */
export function recordingSignals(): { signals: OtelOrderOpsSignals; recorded: Recorded[] } {
  const recorded: Recorded[] = [];
  const instrument = (name: string) => {
    const push = (value: number, attributes: Attributes = {}): void => {
      recorded.push({ name, value, attributes });
    };
    return { add: push, record: push };
  };
  const meter = { createCounter: instrument, createHistogram: instrument } as unknown as Meter;
  return { signals: new OtelOrderOpsSignals(() => meter), recorded };
}

/** The `[labels, value]` pairs recorded under `name`. */
export const countsOf = (recorded: readonly Recorded[], name: string): [Attributes, number][] =>
  recorded.filter((entry) => entry.name === name).map(({ attributes, value }) => [attributes, value]);

/** The JSON lines a spied logger call received, parsed. */
export const loggedEvents = (spy: { mock: { calls: unknown[][] } }): Record<string, unknown>[] =>
  spy.mock.calls.map(([line]) => JSON.parse(line as string) as Record<string, unknown>);
