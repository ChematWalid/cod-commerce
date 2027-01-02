import type { StoreChangedEvent, TenantLifecycleHook } from '@cod/plugin-tenancy';
import { asOperationContext } from '@cod/plugin-tenancy';
import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ArchivedStoreHook } from '../../infrastructure/archived-store.hook';

const ctx = asOperationContext({});
const archived: StoreChangedEvent = { businessId: toBusinessId('7'), storeId: toStoreId('11'), change: 'status' };

const hookOf = (isUnsettled: boolean) => {
  const registered: TenantLifecycleHook[] = [];
  const registrar = { register: (hook: TenantLifecycleHook) => void registered.push(hook) };
  const hook = new ArchivedStoreHook(registrar, { isUnsettledIn: () => Promise.resolve(isUnsettled) });
  hook.onApplicationBootstrap();
  return { hook, registered };
};

describe('archiving a store', () => {
  it('is refused while a parcel of it waits for an answer, and the refusal says what to do', async () => {
    const { hook, registered } = hookOf(true);

    await expect(hook.storeChanged(ctx, archived)).rejects.toMatchObject({
      code: 'carriers.store-awaits-parcel-answer',
      message: expect.stringContaining('page of its order') as string,
    });
    expect(registered).toEqual([hook]);
  });

  it.each([
    ['once none does', false, archived],
    ['and no other change of a store asks', true, { ...archived, change: 'settings' as const }],
  ])('goes on %s', async (_name, isUnsettled, event) => {
    await expect(hookOf(isUnsettled).hook.storeChanged(ctx, event)).resolves.toBeUndefined();
  });
});
