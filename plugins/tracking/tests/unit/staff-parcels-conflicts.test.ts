import { MOVE_CONFLICT_CODE } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { StaffParcelsAdapter } from '../../infrastructure/staff-parcels.adapter';
import { PARCEL } from '../fixtures/event-world';

vi.mock('@cod/plugin-tenancy', async (original) => ({
  ...(await original<object>()),
  tenantOf: () => ({ businessId: '9' }),
}));

const CTX = {} as RequestContext;
const ASKS: Readonly<Record<string, (parcels: StaffParcelsAdapter) => Promise<unknown>>> = {
  'a correction': (parcels) =>
    parcels.correctEnd(CTX, {
      ...{ codOrderId: '3', endId: '600', to: 'on_the_way', reason: null, lostAt: null },
      reverseReturnIds: [],
    }),
  'a new stage': (parcels) => parcels.set(CTX, '3', 'delivered'),
  'a loss': (parcels) => parcels.markLost(CTX, '3', { reason: 'Stolen', lostAt: new Date(0) }),
  'a closed order': (parcels) => parcels.closeOrder(CTX, '3'),
};

function parcelsFailingWith(error: Error): StaffParcelsAdapter {
  const fail = () => Promise.reject(error);
  type Dependencies = ConstructorParameters<typeof StaffParcelsAdapter>;
  const dependencies = [
    { ofOrders: () => Promise.resolve([PARCEL]) },
    { apply: fail, markLost: fail },
    { findOneByUserId: () => Promise.resolve({ id: 1 }) },
    { close: fail },
    { correct: fail },
    { correctionsOf: () => Promise.resolve([]) },
  ] as unknown as Dependencies;
  return new StaffParcelsAdapter(...dependencies);
}

describe('what staff ask of a parcel somebody else is changing', () => {
  it.each(Object.entries(ASKS))('%s says to try again on a lock conflict', async (_name, ask) => {
    const parcels = parcelsFailingWith(Object.assign(new Error('deadlock detected'), { code: '40P01' }));

    await expect(ask(parcels)).rejects.toMatchObject({ code: MOVE_CONFLICT_CODE });
  });

  it.each(Object.entries(ASKS))('%s keeps any other fault as it is', async (_name, ask) => {
    const fault = new Error('the fault');

    await expect(ask(parcelsFailingWith(fault))).rejects.toBe(fault);
  });
});
