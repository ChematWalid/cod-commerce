import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { type EventBus, Logger, type Type, type VendureEvent } from '@vendure/core';
import { vi } from 'vitest';

interface Subscription {
  readonly type: Type<VendureEvent>;
  readonly handle: (event: VendureEvent) => void;
}

export function committingBus() {
  const pending: VendureEvent[] = [];
  const subscriptions: Subscription[] = [];
  const bus = {
    ofType: (type: Type<VendureEvent>) => ({
      subscribe: (handle: Subscription['handle']) => subscriptions.push({ type, handle }),
    }),
    publish: (event: VendureEvent) => Promise.resolve(pending.push(event)),
  } as unknown as EventBus;
  const commit = () => {
    for (const event of pending.splice(0)) {
      for (const { type, handle } of subscriptions) if (event instanceof type) handle(event);
    }
  };
  return { bus, commit };
}

export function recordedSignals() {
  const added: [string, number, Attributes][] = [];
  const seeded: [string, Attributes][] = [];
  const timed: [string, number, Attributes][] = [];
  const lines: unknown[] = [];
  const createCounter = (name: string) => ({
    add: (value: number, on: Attributes) => (value === 0 ? seeded.push([name, on]) : added.push([name, value, on])),
  });
  const createHistogram = (name: string) => ({
    record: (value: number, on: Attributes) => timed.push([name, value, on]),
  });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter, createHistogram } as unknown as Meter);
  for (const level of ['info', 'warn', 'error'] as const) {
    vi.spyOn(Logger, level).mockImplementation((line: string) => {
      lines.push(JSON.parse(line));
    });
  }
  return { added, seeded, timed, lines };
}
