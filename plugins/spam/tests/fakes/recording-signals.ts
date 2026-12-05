import type { Attributes, Meter } from '@opentelemetry/api';
import { OtelSpamSignals } from '../../infrastructure/spam-signals';

/** One value added to a counter or recorded on a histogram. */
export interface Recorded {
  readonly name: string;
  readonly value: number;
  readonly attributes: Attributes;
}

/** The real {@link OtelSpamSignals} on an in-memory meter; `recorded` keeps every value in order. */
export function recordingSignals(): { signals: OtelSpamSignals; recorded: Recorded[] } {
  const recorded: Recorded[] = [];
  const instrument = (name: string) => {
    const push = (value: number, attributes: Attributes = {}): void => {
      recorded.push({ name, value, attributes });
    };
    return { add: push, record: push };
  };
  const meter = { createCounter: instrument, createHistogram: instrument } as unknown as Meter;
  return { signals: new OtelSpamSignals(() => meter), recorded };
}

/** The real {@link OtelSpamSignals} on a meter whose every `add` and `record` throws. */
export function failingSignals(): OtelSpamSignals {
  const instrument = () => {
    const fail = (): void => {
      throw new RangeError('meter down');
    };
    return { add: fail, record: fail };
  };
  return new OtelSpamSignals(() => ({ createCounter: instrument, createHistogram: instrument }) as unknown as Meter);
}

/** The counter values of `name`, as `[labels, value]` pairs. */
export const countsOf = (recorded: readonly Recorded[], name: string): [Attributes, number][] =>
  recorded.filter((entry) => entry.name === name).map(({ attributes, value }) => [attributes, value]);
