import {
  EntityNotFoundError,
  getConfigurationFunction,
  type Injector,
  type RequestContext,
  type RuntimeVendureConfig,
  type StockLevel,
} from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformStockStrategy } from '../../infrastructure/platform-stock-strategy';
import { TenancyPlugin } from '../../tenancy.plugin';

const DEFAULT_CHANNEL = 1;
const STORE_CHANNEL = 7;
const VARIANT = 42;
const LEVELS = [{ stockOnHand: 5, stockAllocated: 2 }] as StockLevel[];

const contextOf = (apiType: 'admin' | 'shop', channelId: number): RequestContext =>
  ({ apiType, channelId }) as RequestContext;

describe('PlatformStockStrategy', () => {
  const query = vi.fn<(sql: string, parameters: unknown[]) => Promise<unknown[]>>();
  const strategy = new PlatformStockStrategy();

  beforeEach(async () => {
    query.mockReset().mockResolvedValue([]);
    const services = {
      getRepository: () => ({ query }),
      getDefaultChannel: () => Promise.resolve({ id: DEFAULT_CHANNEL }),
    };
    await strategy.init({ get: () => services } as unknown as Injector);
  });

  it('answers the figures of a variant on the channel', async () => {
    query.mockResolvedValue([{}]);

    const stock = await strategy.getAvailableStock(contextOf('shop', STORE_CHANNEL), VARIANT, LEVELS);

    expect(stock).toEqual({ stockOnHand: 5, stockAllocated: 2 });
    expect(query.mock.calls[0]?.[1]).toEqual([VARIANT, STORE_CHANNEL]);
  });

  it.each([
    ["a shopper on another store's channel", contextOf('shop', STORE_CHANNEL)],
    ["a member on another store's channel", contextOf('admin', STORE_CHANNEL)],
    ['a shopper on the default channel', contextOf('shop', DEFAULT_CHANNEL)],
  ])('knows no such variant for %s, whatever its stock', async (_who, ctx) => {
    await expect(strategy.getAvailableStock(ctx, VARIANT, LEVELS)).rejects.toBeInstanceOf(EntityNotFoundError);
    await expect(strategy.getAvailableStock(ctx, VARIANT, [])).rejects.toBeInstanceOf(EntityNotFoundError);
  });

  it('answers an admin request on the default channel, which the catalog takes every variant out of', async () => {
    const stock = await strategy.getAvailableStock(contextOf('admin', DEFAULT_CHANNEL), VARIANT, LEVELS);

    expect(stock).toEqual({ stockOnHand: 5, stockAllocated: 2 });
  });

  it('is what every server with the tenancy plugin counts stock with', async () => {
    const config = {
      authOptions: { customPermissions: [] },
      customFields: { Administrator: [] },
      catalogOptions: {},
    } as unknown as RuntimeVendureConfig;

    await getConfigurationFunction(TenancyPlugin)?.(config);

    expect(config.catalogOptions.stockLocationStrategy).toBeInstanceOf(PlatformStockStrategy);
  });
});
