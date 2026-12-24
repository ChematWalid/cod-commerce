import { ORDER_CARRIER_ERROR_CODES as C, type TenantScope, toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrderCarrierService } from '../../application/order-carrier.service';
import type { CarrierOrder, DispatchCaller } from '../../domain/ports/order-carrier.port';

const SCOPE: TenantScope = { businessId: toBusinessId('1') };
const MANAGER: DispatchCaller = { scope: SCOPE, storeIds: ['11'] };
const AGENT: DispatchCaller = { ...MANAGER, assigned: { storeIds: ['11'], administratorId: '41' } };
const ORDER: CarrierOrder = { storeId: '11', status: 'Confirmed', assigneeId: '42' };

describe('OrderCarrierService', () => {
  let steps: string[];
  let order: CarrierOrder | undefined;
  /** The order once its lock is held, when it changed while waiting for it. */
  let lockedOrder: CarrierOrder | undefined;
  let accountFound: boolean;
  let liveParcel: boolean;

  /** `caller` asks for account 77 on order 5. */
  const change = (caller: DispatchCaller, accountId: string | null = '77'): Promise<void> => {
    const step = <T>(name: string, answer: T): Promise<T> => {
      steps.push(name);
      return Promise.resolve(answer);
    };
    return new OrderCarrierService<null>({
      reach: { run: (_ctx, work) => work(caller) },
      orders: {
        find: () => step('read order', order),
        lock: () => step('lock order', lockedOrder ?? order),
        setCarrier: (_scope, _storeIds, id, account) => step(`set ${id} to ${String(account)}`, true),
      },
      accounts: { share: () => step('share account', accountFound) },
      parcels: { hasLive: () => step('read parcels', liveParcel) },
      activity: { carrierChanged: (_scope, { codOrderId }) => step(`record ${codOrderId}`, undefined) },
    }).setCarrier(null, '5', accountId);
  };

  beforeEach(() => {
    steps = [];
    order = ORDER;
    lockedOrder = undefined;
    accountFound = true;
    liveParcel = false;
  });

  it('locks the order before it shares the account, then writes and records', async () => {
    // Act
    await change(MANAGER);

    // Assert
    expect(steps).toEqual(['read order', 'lock order', 'share account', 'read parcels', 'set 5 to 77', 'record 5']);
  });

  it('clears the carrier without asking for an account', async () => {
    // Act
    await change(MANAGER, null);

    // Assert
    expect(steps).toEqual(['read order', 'lock order', 'read parcels', 'set 5 to null', 'record 5']);
  });

  it('lets an assigned-only caller change their own order', async () => {
    // Arrange
    order = { ...ORDER, assigneeId: '41' };

    // Act
    await change(AGENT);

    // Assert
    expect(steps).toContain('set 5 to 77');
  });

  it.each([
    ['an unknown order', MANAGER, undefined, C.ORDER_NOT_FOUND],
    ['an order of a store out of reach', MANAGER, { ...ORDER, storeId: '12' }, C.ORDER_NOT_FOUND],
    ["another member's order for an assigned-only caller", AGENT, ORDER, C.ORDER_NOT_FOUND],
  ])('refuses %s without locking it', async (_label, caller, found, code) => {
    // Arrange
    order = found;

    // Act
    const refused = change(caller);

    // Assert
    await expect(refused).rejects.toMatchObject({ code });
    expect(steps).toEqual(['read order']);
  });

  it.each([
    ['is not Confirmed', { ...ORDER, status: 'Shipped' as const }, C.ORDER_NOT_CONFIRMED],
    ['left the reach of the caller', { ...ORDER, storeId: '12' }, C.ORDER_NOT_FOUND],
  ])('refuses an order that %s once it is locked', async (_label, found, code) => {
    // Arrange
    lockedOrder = found;

    // Act
    const refused = change(MANAGER);

    // Assert
    await expect(refused).rejects.toMatchObject({ code });
    expect(steps).toEqual(['read order', 'lock order']);
  });

  it('refuses an account that is not found, and an order with a live parcel, writing nothing', async () => {
    // Act
    accountFound = false;
    await expect(change(MANAGER)).rejects.toMatchObject({ code: 'carriers.account-not-found' });
    accountFound = true;
    liveParcel = true;
    await expect(change(MANAGER)).rejects.toMatchObject({ code: C.PARCEL_LIVE });

    // Assert
    expect(steps.filter((name) => /^(set|record)/.test(name))).toEqual([]);
  });
});
