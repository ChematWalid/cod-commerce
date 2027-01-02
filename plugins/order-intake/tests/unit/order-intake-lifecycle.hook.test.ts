import { asOperationContext, type StoreChangedEvent, type TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { toBusinessId, toStoreId, UNFINISHED_ORDER_STATES } from '@cod/shared';
import { In } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { OrderChannelProvisioning } from '../../infrastructure/vendure/order-channel-provisioning';
import { OrderIntakeLifecycleHook } from '../../infrastructure/vendure/order-intake-lifecycle.hook';

const ctx = asOperationContext({});
const archived: StoreChangedEvent = { businessId: toBusinessId('7'), storeId: toStoreId('11'), change: 'status' };

const hookWith = (open: number) => {
  const count = vi.fn(() => Promise.resolve(open));
  const repositories = { for: () => ({ count }) } as unknown as TenantRepositoryFactory;
  const provisioning = {} as OrderChannelProvisioning;
  return { count, hook: new OrderIntakeLifecycleHook({ register: vi.fn() }, provisioning, repositories) };
};

describe('archiving a store with orders', () => {
  it('is refused while one is not finished, and the refusal says what to do', async () => {
    const { count, hook } = hookWith(1);

    await expect(hook.storeChanged(ctx, archived)).rejects.toMatchObject({
      code: 'order-intake.store-has-open-orders',
      message: expect.stringContaining('orders page') as string,
    });
    expect(count).toHaveBeenCalledWith(expect.objectContaining({ businessId: '7' }), {
      storeId: '11',
      status: In([...UNFINISHED_ORDER_STATES]),
    });
  });

  it('goes on once all are, and no other change of a store asks', async () => {
    await expect(hookWith(0).hook.storeChanged(ctx, archived)).resolves.toBeUndefined();
    await expect(hookWith(1).hook.storeChanged(ctx, { ...archived, change: 'domain' })).resolves.toBeUndefined();
  });
});
