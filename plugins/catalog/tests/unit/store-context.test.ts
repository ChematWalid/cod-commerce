import type { BusinessStoreDirectory } from '@cod/plugin-tenancy';
import { toBusinessId, toStoreId } from '@cod/shared';
import type { Channel, ChannelService, RequestContext, RequestContextService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import type { StoreScope } from '../../domain/store-scope';
import { ProductNotFoundError } from '../../domain/errors';
import type { CatalogCommandReads, CatalogPackEntries } from '../../infrastructure/catalog-command-use-cases';
import { CatalogPackUpkeep } from '../../infrastructure/catalog-pack-upkeep';
import { CatalogStoreContexts, CatalogUpkeepContexts } from '../../infrastructure/store-context';

const SCOPE: StoreScope = { businessId: toBusinessId('1001'), storeId: toStoreId('2001') };
const STORE_CHANNEL = { id: 7 } as unknown as Channel;
const DEFAULT_CHANNEL = { id: 1 } as unknown as Channel;

/** A context standing in for Vendure's: `copy(channel)` keeps whatever else it carries, as Vendure's does. */
function aContext(channel: Channel, carried: Record<string, unknown> = {}): RequestContext {
  const ctx = {
    ...carried,
    channelId: channel.id,
    copy: (next: Channel) => aContext(next, carried),
  };
  return ctx as unknown as RequestContext;
}

function arranged({ business = 'active', store = 'active' } = {}) {
  const directoryContexts: unknown[] = [];
  const created: unknown[] = [];
  const directory = {
    isActiveBusiness: (ctx: unknown) => {
      directoryContexts.push(ctx);
      return Promise.resolve(business === 'active');
    },
    storesOf: () => Promise.resolve([{ id: SCOPE.storeId, status: store, channelId: 7 }]),
  } as unknown as BusinessStoreDirectory;
  const channels = {
    findOne: () => Promise.resolve(STORE_CHANNEL),
    getDefaultChannel: () => Promise.resolve(DEFAULT_CHANNEL),
  } as unknown as ChannelService;
  const contexts = {
    create: (input: { channelOrToken?: Channel }) => {
      created.push(input);
      return Promise.resolve(aContext(input.channelOrToken ?? DEFAULT_CHANNEL));
    },
  } as unknown as RequestContextService;
  return {
    stores: new CatalogStoreContexts(directory, channels, contexts),
    upkeep: new CatalogUpkeepContexts(directory, channels, contexts),
    directoryContexts,
    created,
  };
}

describe('CatalogStoreContexts.storeContext', () => {
  it('builds a fresh store-channel context when it is given none to join', async () => {
    // Arrange
    const { stores, created } = arranged();

    // Act
    const ctx = await stores.storeContext(SCOPE);

    // Assert
    expect(ctx.channelId).toBe(7);
    expect(created).toHaveLength(2);
  });

  it('joins the transaction of the context it is given: every read and the answer carry it (#260, D2282)', async () => {
    // Arrange
    const { stores, created, directoryContexts } = arranged();
    const within = aContext(DEFAULT_CHANNEL, { transaction: 'delivery' });

    // Act
    const ctx = await stores.storeContext(SCOPE, within);

    // Assert
    expect(created).toEqual([]);
    expect(directoryContexts[0]).toBe(within);
    expect(ctx).toMatchObject({ channelId: 7, transaction: 'delivery' });
  });
});

describe('the contexts of a suspended business', () => {
  it('are refused to everyone but the platform upkeep', async () => {
    // Arrange
    const { stores, upkeep } = arranged({ business: 'suspended' });

    // Act
    const ordinary = stores.storeContext(SCOPE);
    const forUpkeep = await upkeep.storeContext(SCOPE);

    // Assert
    await expect(ordinary).rejects.toBeInstanceOf(ProductNotFoundError);
    await expect(stores.assertScope(forUpkeep, SCOPE)).rejects.toBeInstanceOf(ProductNotFoundError);
    await expect(upkeep.assertScope(forUpkeep.copy(STORE_CHANNEL), SCOPE)).resolves.toBeUndefined();
  });

  it('open for the pack upkeep inside the transaction it is given (#260, D2282)', async () => {
    // Arrange
    const { upkeep, created } = arranged({ business: 'suspended' });
    const packUpkeep = new CatalogPackUpkeep({} as CatalogPackEntries, {} as CatalogCommandReads, upkeep);
    const within = aContext(DEFAULT_CHANNEL, { transaction: 'delivery' });

    // Act
    const ctx = await packUpkeep.storeContext(SCOPE, within);

    // Assert
    expect(created).toEqual([]);
    expect(ctx).toMatchObject({ channelId: 7, transaction: 'delivery' });
  });

  it('never open an archived store or another channel, not even for the upkeep', async () => {
    // Arrange
    const archived = arranged({ store: 'archived' });
    const live = arranged();

    // Act
    const opening = archived.upkeep.storeContext(SCOPE);
    const elsewhere = live.upkeep.assertScope(aContext({ id: 8 } as unknown as Channel), SCOPE);

    // Assert
    await expect(opening).rejects.toBeInstanceOf(ProductNotFoundError);
    await expect(elsewhere).rejects.toBeInstanceOf(ProductNotFoundError);
  });
});
