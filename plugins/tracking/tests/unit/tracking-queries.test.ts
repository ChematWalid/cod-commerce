import type { EveryStorePermissions } from '@cod/plugin-tenancy';
import type { PermissionKey } from '@cod/shared';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { TrackingQueries } from '../../api/tracking-queries';
import { TrackingRefusalError } from '../../domain/errors';

const CTX = {} as RequestContext;
const queriesOf = (...held: PermissionKey[]) =>
  new TrackingQueries({
    heldOf: (_ctx: RequestContext, keys: readonly PermissionKey[]) =>
      Promise.resolve(new Set(keys.filter((key) => held.includes(key)))),
  } as unknown as EveryStorePermissions);

describe('a tracking query', () => {
  it.each(['awaiting', 'paid', 'withdrawn'])(
    'by payout "%s" is refused without the carrier cash of every store, also for one order number',
    async (payout) => {
      await expect(queriesOf('tracking.view').read(CTX, { payout })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(queriesOf().read(CTX, { payout, q: '#00000042' })).rejects.toBeInstanceOf(ForbiddenError);
    },
  );

  it('by payout is read for who sees the carrier cash of every store', async () => {
    const { tracking } = await queriesOf('finance.carrier-cash.view').read(CTX, { payout: 'paid' });

    expect(tracking.payout).toBe('paid');
  });

  it('without a payout needs no finance key', async () => {
    const { orders, tracking } = await queriesOf().read(CTX, { q: '#00000042', late: '1' });

    expect([orders.q, tracking.late]).toEqual(['#00000042', true]);
  });

  it('of an unknown payout is invalid input', async () => {
    await expect(queriesOf().read(CTX, { payout: 'lost' })).rejects.toBeInstanceOf(TrackingRefusalError);
  });
});
