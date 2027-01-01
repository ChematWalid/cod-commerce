import type { CatalogProductNews } from '@cod/plugin-catalog';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import type { EventBus, RequestContext, TransactionalConnection, VendureEvent } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_METRICS } from '../../domain/constants';
import { CatalogStorefrontNews } from '../../infrastructure/catalog-storefront-news';
import { SoldOutSignals } from '../../infrastructure/sold-out.signals';

const TRANSACTION = Symbol('transaction');
const inTransaction = (queryRunner: { readonly isTransactionActive: boolean }) =>
  new RequestTenantScope({ [TRANSACTION]: queryRunner } as unknown as RequestContext, toBusinessId('9'));
const aTransaction = () => inTransaction({ isTransactionActive: true });
const variant = (before: number, after: number, variantId = '42') => ({ productId: '1', variantId, before, after });

const added: [string, number, Attributes][] = [];

function booted() {
  const pending: VendureEvent[] = [];
  let deliver: (event: VendureEvent) => void = () => undefined;
  const bus = {
    ofType: () => ({
      subscribe: (handle: (event: VendureEvent) => void) => {
        deliver = handle;
      },
    }),
    publish: (event: VendureEvent) => {
      pending.push(event);
      return Promise.resolve();
    },
  } as unknown as EventBus;
  const connection = {
    getRepository: (ctx: Record<symbol, unknown>) => ({ queryRunner: ctx[TRANSACTION] }),
  } as unknown as TransactionalConnection;
  const signals = new SoldOutSignals(bus, connection);
  signals.onApplicationBootstrap();
  const stockChanged = vi.fn(() => Promise.resolve());
  const news = new CatalogStorefrontNews({ stockChanged } as unknown as CatalogProductNews, signals);
  const commit = () => {
    pending.splice(0).forEach(deliver);
  };
  return { news, stockChanged, commit };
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

const counted = (...states: readonly string[]) => states.map((to) => [INVENTORY_METRICS.soldOutChanged, 1, { to }]);

describe('variants that sell out or come back on sale', () => {
  it('are counted by what they became, only after the commit', async () => {
    const { news, stockChanged, commit } = booted();
    const changes = [variant(2, 0, '41'), variant(1, -1, '42'), variant(0, 5, '43'), variant(5, 3, '44')];

    await news.stockChanged(aTransaction(), '5', changes);
    expect(added).toEqual([]);
    commit();

    expect(stockChanged).toHaveBeenCalledTimes(1);
    expect(added).toEqual(counted('sold-out', 'sold-out', 'on-sale'));
  });

  it('are not counted when one transaction gives units back and takes them again', async () => {
    const { news, commit } = booted();
    const scope = aTransaction();

    await news.stockChanged(scope, '5', [variant(0, 2)]);
    await news.stockChanged(scope, '5', [variant(2, 0)]);
    commit();

    expect(added).toEqual([]);
  });

  it('are counted once for a transaction of several steps, from its first to its last', async () => {
    const { news, commit } = booted();
    const scope = aTransaction();

    await news.stockChanged(scope, '5', [variant(5, 3)]);
    await news.stockChanged(scope, '5', [variant(3, 0)]);
    await news.stockChanged(scope, '5', [variant(0, -1)]);
    commit();

    expect(added).toEqual(counted('sold-out'));
  });

  it('are counted apart for two transactions at once, and for changes without one', async () => {
    const { news, commit } = booted();
    const [first, second] = [aTransaction(), aTransaction()];
    const without = inTransaction({ isTransactionActive: false });

    await news.stockChanged(first, '5', [variant(1, 0)]);
    await news.stockChanged(second, '5', [variant(0, 1)]);
    await news.stockChanged(without, '5', [variant(1, 0)]);
    await news.stockChanged(without, '5', [variant(0, 1)]);
    commit();

    expect(added).toEqual(counted('sold-out', 'on-sale', 'sold-out', 'on-sale'));
  });
});
