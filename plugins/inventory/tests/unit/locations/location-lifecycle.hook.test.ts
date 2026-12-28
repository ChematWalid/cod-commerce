import { asOperationContext, type StoreNamesService } from '@cod/plugin-tenancy';
import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import type { LocationAdminService } from '../../../application/locations/location-admin.service';
import { LocationLifecycleHook } from '../../../infrastructure/locations/location-lifecycle.hook';

const event = { businessId: toBusinessId('7'), storeId: toStoreId('5'), channelId: 4 };

function setUp(names: ReadonlyMap<string, string>) {
  const openFirst = vi.fn(() => Promise.resolve());
  const registrar = { register: vi.fn() };
  const storeNames = { namesOf: () => Promise.resolve(names) } as unknown as StoreNamesService;
  const hook = new LocationLifecycleHook(registrar, storeNames, { openFirst } as unknown as LocationAdminService);
  return { hook, registrar, openFirst };
}

describe('a new store', () => {
  it('is heard of once the application boots', () => {
    const { hook, registrar } = setUp(new Map());

    hook.onApplicationBootstrap();

    expect(registrar.register).toHaveBeenCalledWith(hook);
  });

  it('gets its first location, named after it, in the transaction that creates it', async () => {
    const { hook, openFirst } = setUp(new Map([['5', 'My store']]));
    const ctx = asOperationContext({});

    await hook.storeCreated(ctx, event);

    expect(openFirst).toHaveBeenCalledWith(
      { scope: expect.objectContaining({ ctx, businessId: '7' }) as unknown, storeId: '5' },
      'My store',
    );
  });

  it('is not created when its name cannot be read', async () => {
    const { hook, openFirst } = setUp(new Map());

    await expect(hook.storeCreated(asOperationContext({}), event)).rejects.toThrow('has no name');
    expect(openFirst).not.toHaveBeenCalled();
  });
});
