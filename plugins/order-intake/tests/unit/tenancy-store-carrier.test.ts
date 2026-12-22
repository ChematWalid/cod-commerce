import { type StoreCarrierDefaults, StorefrontStoreContexts } from '@cod/plugin-tenancy';
import { toBusinessId, toSnowflake, toStoreId } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { asOperationContext, type OperationContext } from '../../domain/ports/operation-context.port';
import { TenancyStoreCarrier } from '../../infrastructure/tenancy-store-carrier.adapter';

const SCOPE = { businessId: toBusinessId('1'), storeId: toStoreId('11') };
const defaultOf = vi.fn(() => Promise.resolve('88'));
const adapter = new TenancyStoreCarrier({ defaultOf } as unknown as StoreCarrierDefaults);

/** The context the storefront guard builds for `storeId`, whose row defaults to `carrier`. */
async function storefrontContextOf(storeId: string, carrier: string | null): Promise<OperationContext> {
  const store = {
    businessId: SCOPE.businessId,
    storeId: toStoreId(storeId),
    channelId: 3,
    soldOutBehavior: 'keep',
    language: 'ar',
    defaultCarrierId: carrier === null ? null : toSnowflake(carrier),
  } as const;
  const contexts = new StorefrontStoreContexts({
    forStore: () => Promise.resolve({ ctx: {} as RequestContext, store }),
  });
  return asOperationContext((await contexts.forStore(storeId)) ?? {});
}

describe('TenancyStoreCarrier', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([['77'], [null]])('answers the default the storefront context read (%s), with no query', async (carrier) => {
    // Arrange
    const ctx = await storefrontContextOf('11', carrier);

    // Act
    const found = await adapter.defaultOf(ctx, SCOPE);

    // Assert
    expect(found).toBe(carrier);
    expect(defaultOf).not.toHaveBeenCalled();
  });

  it.each([
    ['a dashboard context', () => Promise.resolve(asOperationContext({}))],
    ["another store's context", () => storefrontContextOf('12', '99')],
  ])("reads the store's own default within the scope for %s", async (_label, contextOf) => {
    // Arrange
    const ctx = await contextOf();

    // Act
    const found = await adapter.defaultOf(ctx, SCOPE);

    // Assert
    expect(found).toBe('88');
    expect(defaultOf).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ businessId: '1' }), '11');
  });
});
