import { type MeterProvider, metrics } from '@opentelemetry/api';
import { toBusinessId } from '@cod/shared';
import { Logger } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantSecretProviderRegistry } from '../../application/provider-registry';
import { OtelSecretSignals } from '../../infrastructure/secret.signals';

const added: [string, number, unknown][] = [];
const instrument = (name: string) => ({
  add: (value: number, labels: unknown) => added.push([name, value, labels]),
  record: (value: number) => added.push([name, value, undefined]),
});
metrics.setGlobalMeterProvider({
  getMeter: () => ({ createCounter: instrument, createGauge: instrument }),
} as unknown as MeterProvider);

const scope = { businessId: toBusinessId('42') };
const build = (): OtelSecretSignals => {
  const providers = new TenantSecretProviderRegistry();
  providers.register({ provider: 'carrier', refPattern: /^[0-9]+$/ });
  return new OtelSecretSignals(providers);
};

describe('tenant secret signals (#558)', () => {
  beforeEach(() => {
    added.length = 0;
    vi.restoreAllMocks();
  });

  it('seeds every series at 0', () => {
    build().onApplicationBootstrap();

    expect(added).toHaveLength(9);
    expect(added.every(([, value]) => value === 0)).toBe(true);
  });

  it('counts and audits a change with ids only', () => {
    const log = vi.spyOn(Logger, 'info').mockImplementation(() => undefined);

    build().changed(scope, 'replaced', '7', 'carrier');

    expect(added).toEqual([['tenant_secret_operations_total', 1, { op: 'replaced', result: 'ok' }]]);
    expect(JSON.parse(log.mock.calls[0]?.[0] as string)).toEqual({
      event: 'secrets.replaced',
      actor: 'system',
      businessId: '42',
      secretId: '7',
      provider: 'carrier',
    });
  });

  it('counts an unreadable secret by its provider', () => {
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    build().unreadable(scope, 'carrier', '7');

    expect(added).toEqual([['tenant_secret_unreadable_total', 1, { provider: 'carrier' }]]);
  });

  it('counts failures, rewraps and what is left', () => {
    vi.spyOn(Logger, 'info').mockImplementation(() => undefined);
    const signals = build();

    signals.failed('set');
    signals.rewrapped(scope.businessId, 'k2');
    signals.rewrapFailed();
    signals.pending(3);

    expect(added).toEqual([
      ['tenant_secret_operations_total', 1, { op: 'set', result: 'failed' }],
      ['kek_rewrap_total', 1, { result: 'ok' }],
      ['kek_rewrap_total', 1, { result: 'failed' }],
      ['kek_rewrap_pending', 3, undefined],
    ]);
  });

  it('never lets a failing recorder reach the caller', () => {
    vi.spyOn(Logger, 'warn').mockImplementation(() => {
      throw new Error('log down');
    });
    vi.spyOn(Logger, 'info').mockImplementation(() => {
      throw new Error('log down');
    });
    const signals = build();

    expect(() => {
      signals.changed(scope, 'set', '7');
    }).not.toThrow();
    expect(() => {
      signals.unreadable(scope, 'carrier', '7');
    }).not.toThrow();
  });
});
