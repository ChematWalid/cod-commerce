import type { CatalogProductNews } from '@cod/plugin-catalog';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import type { EventBus, RequestContext, VendureEvent } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_METRICS } from '../../domain/constants';
import { CatalogStorefrontNews } from '../../infrastructure/catalog-storefront-news';
import { SoldOutSignals } from '../../infrastructure/sold-out.signals';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const variant = (before: number, after: number) => ({ productId: '1', variantId: '42', before, after });

const added: [string, number, Attributes][] = [];

function booted() {
  const pending: VendureEvent[] = [];
  let deliver: (event: VendureEvent) => void = () => undefined;
  const signals = new SoldOutSignals({
    ofType: () => ({
      subscribe: (handle: (event: VendureEvent) => void) => {
        deliver = handle;
      },
    }),
    publish: (event: VendureEvent) => {
      pending.push(event);
      return Promise.resolve();
    },
  } as unknown as EventBus);
  signals.onApplicationBootstrap();
  const stockChanged = vi.fn(() => Promise.resolve());
  const news = new CatalogStorefrontNews({ stockChanged } as unknown as CatalogProductNews, signals);
  const commit = () => {
    pending.forEach(deliver);
  };
  return { news, stockChanged, pending, commit };
}

beforeEach(() => {
  added.length = 0;
  const createCounter = (name: string) => ({
    add: (value: number, on: Attributes) => added.push([name, value, on]),
  });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('variants that sell out or come back on sale', () => {
  it('are counted by what they became, only after the commit', async () => {
    const { news, stockChanged, commit } = booted();
    const changes = [variant(2, 0), variant(1, -1), variant(0, 5)];

    await news.stockChanged(SCOPE, '5', changes);
    expect(added).toEqual([]);
    commit();

    expect(stockChanged).toHaveBeenCalledTimes(1);
    expect(added).toEqual([
      [INVENTORY_METRICS.soldOutChanged, 1, { to: 'sold-out' }],
      [INVENTORY_METRICS.soldOutChanged, 1, { to: 'sold-out' }],
      [INVENTORY_METRICS.soldOutChanged, 1, { to: 'on-sale' }],
    ]);
  });

  it('publish nothing while units stay on either side of 0', async () => {
    const { news, pending } = booted();

    await news.stockChanged(SCOPE, '5', [variant(5, 3), variant(0, -2)]);

    expect(pending).toEqual([]);
  });
});
