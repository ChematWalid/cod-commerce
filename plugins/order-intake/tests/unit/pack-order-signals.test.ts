import { type MeterProvider, metrics } from '@opentelemetry/api';
import type { EventBus, VendureEvent } from '@vendure/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { PackOrderSignals } from '../../infrastructure/pack-order.signals';
import { A_CONTEXT } from '../support/recording-ports';

const counted: { name: string; count: number; labels: unknown }[] = [];
metrics.setGlobalMeterProvider({
  getMeter: () => ({
    createCounter: (name: string) => ({
      add: (count: number, labels: unknown) => counted.push({ name, count, labels }),
    }),
  }),
} as unknown as MeterProvider);

function booted() {
  const uncommitted: VendureEvent[] = [];
  let deliver: (event: VendureEvent) => void = () => undefined;
  const bus = {
    ofType: () => ({ subscribe: (handle: typeof deliver) => (deliver = handle) }),
    publish: (event: VendureEvent & { readonly ctx?: unknown }) => {
      if (event.ctx === A_CONTEXT) uncommitted.push(event);
      else deliver(event);
      return Promise.resolve();
    },
  } as unknown as EventBus;
  const signals = new PackOrderSignals(bus);
  signals.onApplicationBootstrap();
  return {
    signals,
    commit: () => {
      uncommitted.forEach((event) => {
        deliver(event);
      });
    },
  };
}

beforeEach(() => {
  counted.length = 0;
});

describe('the count of pack orders', () => {
  it('starts every channel at 0', () => {
    booted();

    expect(counted.length).toBeGreaterThan(0);
    expect(counted.every(({ count }) => count === 0)).toBe(true);
    expect(counted.map(({ labels }) => labels)).toContainEqual({ channel: 'storefront' });
  });

  it('counts an order by its channel, only after the commit', async () => {
    const { signals, commit } = booted();
    counted.length = 0;

    await signals.placed(A_CONTEXT, 'dashboard');
    expect(counted).toEqual([]);
    commit();

    expect(counted).toEqual([{ name: 'pack_orders_total', count: 1, labels: { channel: 'dashboard' } }]);
  });
});
