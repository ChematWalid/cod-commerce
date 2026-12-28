import { type BusinessId, type StoreId, toBusinessId, toSnowflake, toStoreId } from '@cod/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StockLocationConvergeService } from '../../application/stock-location-converge.service';
import { StockLocationConvergeFailedError } from '../../domain/errors';
import type { BusinessStoreDirectory } from '../../domain/ports/business-store-directory.port';
import { asOperationContext, type OperationContext } from '../../domain/ports/operation-context';
import type {
  StockLevelSeedPage,
  StockLevelSeedPort,
  StockLevelSeedRequest,
} from '../../domain/ports/stock-level-seed.port';
import type { TenantStoresPort } from '../../domain/ports/tenant-stores.port';
import { newStore, type Store } from '../../domain/store';
import { FakeChannelProvisioner, inlineTransaction } from '../fakes/fakes';

const ctx = asOperationContext({});
const VARIANTS_PER_PAGE = 2;

const storeOf = (business: string, id: string, channelId: number, fields: Partial<Store> = {}): Store => ({
  ...newStore({
    id: toStoreId(toSnowflake(id)),
    businessId: toSnowflake(business),
    channelId,
    sellerId: 3,
    stockLocationId: 1,
    subdomain: `shop-${id}`,
    input: { name: `Shop ${id}`, subdomain: `shop-${id}`, language: 'ar' },
    now: new Date('2026-12-28T10:00:00.000Z'),
  }),
  stockLocationId: null,
  ...fields,
});

class InMemoryStoresAndStock {
  readonly variants = new Map<number, number[]>();
  readonly levels = new Set<string>();
  readonly blockedChannels: number[] = [];
  readonly channels = new FakeChannelProvisioner();
  whileWaitingForTheLock: () => void = () => undefined;

  constructor(readonly stores: Store[]) {}

  readonly directory = {
    allBusinessIds: (_ctx: unknown, afterId: string | undefined) =>
      Promise.resolve(
        [...new Set(this.stores.map((store) => String(store.businessId)))]
          .filter((id) => afterId === undefined || BigInt(id) > BigInt(afterId))
          .slice(0, 1)
          .map((id) => ({ id: toBusinessId(id), ownerRoleId: null, ownerAdministratorId: null })),
      ),
    storesOf: (_ctx: unknown, businessId: BusinessId) =>
      Promise.resolve(this.stores.filter((store) => String(store.businessId) === businessId)),
  } as unknown as BusinessStoreDirectory;

  readonly tenantStores = {
    find: (_ctx: unknown, businessId: BusinessId, id: StoreId) =>
      Promise.resolve(this.stores.find((store) => store.id === id && String(store.businessId) === businessId)),
    update: (_ctx: unknown, _businessId: BusinessId, id: StoreId, write: Partial<Store>) => {
      this.patch(id, write);
      return Promise.resolve();
    },
  } as unknown as TenantStoresPort;

  readonly seeds: StockLevelSeedPort = {
    blockNewVariantsUntilCommit: (_ctx, channelId) => {
      this.blockedChannels.push(channelId);
      this.whileWaitingForTheLock();
      return Promise.resolve();
    },
    seedPage: (...args) => this.seedPage(...args),
  };

  seedPage(_ctx: OperationContext, request: StockLevelSeedRequest): Promise<StockLevelSeedPage> {
    const { channelId, stockLocationId, afterVariantId } = request;
    const page = (this.variants.get(channelId) ?? [])
      .filter((id) => id > afterVariantId && !this.levels.has(`${String(stockLocationId)}:${String(id)}`))
      .slice(0, VARIANTS_PER_PAGE);
    for (const id of page) this.levels.add(`${String(stockLocationId)}:${String(id)}`);
    return Promise.resolve({ seeded: page.length, lastVariantId: page.at(-1) ?? null });
  }

  patch(id: StoreId, write: Partial<Store>): void {
    const index = this.stores.findIndex((store) => store.id === id);
    const saved = this.stores[index];
    if (saved !== undefined) this.stores[index] = { ...saved, ...write };
  }

  service(): StockLocationConvergeService {
    return new StockLocationConvergeService({
      directory: this.directory,
      stores: this.tenantStores,
      channels: this.channels,
      transaction: inlineTransaction,
      seeds: this.seeds,
    });
  }
}

describe('StockLocationConvergeService', () => {
  let world: InMemoryStoresAndStock;

  beforeEach(() => {
    world = new InMemoryStoresAndStock([
      storeOf('100', '501', 11),
      storeOf('100', '502', 12, { status: 'archived' }),
      storeOf('200', '601', 21),
    ]);
    world.variants.set(11, [1, 2, 3, 4, 5]).set(21, [6]);
  });

  it('gives every store of every business, archived ones too, its location and its variants a level row', async () => {
    const report = await world.service().convergeAll(ctx);

    expect(report).toEqual({ stores: 3, located: 3, levels: 6 });
    expect(world.stores.map((store) => store.stockLocationId)).toEqual([301, 302, 303]);
    expect(world.channels.stockLocations.map(({ channelId }) => channelId)).toEqual([11, 12, 21]);
    expect([...world.levels]).toEqual(['301:1', '301:2', '301:3', '301:4', '301:5', '303:6']);
  });

  it('changes nothing on a second run', async () => {
    await world.service().convergeAll(ctx);

    const report = await world.service().convergeAll(ctx);

    expect(report).toEqual({ stores: 3, located: 0, levels: 0 });
    expect(world.channels.stockLocations).toHaveLength(3);
    expect(world.blockedChannels).toEqual([11, 12, 21]);
  });

  it('uses the location another run committed while this one waited for the channel', async () => {
    world.whileWaitingForTheLock = () => {
      for (const store of world.stores) world.patch(store.id, { stockLocationId: 900 + store.channelId });
    };

    const report = await world.service().convergeAll(ctx);

    expect(report).toMatchObject({ stores: 3, located: 0 });
    expect(world.channels.stockLocations).toEqual([]);
    expect(world.levels).toContain('911:1');
  });

  it('names a store that fails and still converges the others', async () => {
    const brokenChannel = 11;
    vi.spyOn(world.seeds, 'seedPage').mockImplementation((...args) =>
      args[1].channelId === brokenChannel ? Promise.reject(new Error('no disk')) : world.seedPage(...args),
    );

    const failure = await world
      .service()
      .convergeAll(ctx)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(StockLocationConvergeFailedError);
    expect(failure).toMatchObject({
      stores: 3,
      failures: [{ businessId: '100', storeId: '501', reason: 'no disk' }],
    });
    expect(world.levels).toContain('303:6');
  });
});
