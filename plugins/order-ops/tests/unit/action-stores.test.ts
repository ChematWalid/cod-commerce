import type { TenantTransaction } from '@cod/plugin-tenancy';
import { type RequestContext, Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionReachPort } from '../../application/action-caller';
import type { OrderMergeService } from '../../application/merge/order-merge.service';
import { ActionStores } from '../../api/action-stores';
import { OrderMerges } from '../../api/merge/order-merges';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderMoveRefusedError } from '../../domain/errors';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';
import { countsOf, loggedEvents, recordingSignals } from '../fakes/recording-order-signals';

vi.mock('@cod/plugin-tenancy', async (original) => ({
  ...(await original<typeof import('@cod/plugin-tenancy')>()),
  tenantOf: () => ({ businessId: '1' }),
}));

const ctx = {} as RequestContext;
const reach = { reachOf: () => Promise.resolve({ storeIds: ['1'] }) } as unknown as ActionReachPort<RequestContext>;
const transactions = {
  run: (_ctx: RequestContext, _scope: unknown, work: (txCtx: RequestContext) => Promise<unknown>) => work(ctx),
} as unknown as TenantTransaction;

/** The stores of an action whose work fails with a Postgres error of SQLSTATE `code`. */
const failingWith = (code: string) => {
  const failure = Object.assign(new Error('phone +213555123456'), { driverError: { code } });
  const { signals, recorded } = recordingSignals();
  const stores = new ActionStores(reach, transactions, signals);
  const merges = { merge: () => Promise.reject(failure) } as unknown as OrderMergeService;
  const merge = () => new OrderMerges(merges, stores, reach, signals).merge(ctx, '10');
  return { failure, recorded, merge, act: () => stores.run(ctx, 'orders.edit', () => Promise.reject(failure)) };
};

describe('an order action on a lock conflict (#607, D5118)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['40P01', '55P03', '40001'])('answers the retryable move conflict for SQLSTATE %s', async (code) => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const { act, recorded } = failingWith(code);

    // Act
    const refused = await act().catch((error: unknown) => error);

    // Assert
    expect(refused).toBeInstanceOf(OrderMoveRefusedError);
    expect(refused).toMatchObject({ code: C.MOVE_CONFLICT });
    expect(countsOf(recorded, M.dbConflicts)).toEqual([[{ flow: 'action', outcome: 'gave_up' }, 1]]);
    expect(loggedEvents(warn)).toEqual([{ event: 'order_db_conflict', flow: 'action', outcome: 'gave_up', code }]);
  });

  it('answers a merge the same way and counts it as a refused merge (issue 529 item 3)', async () => {
    // Arrange
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const { merge, recorded } = failingWith('40P01');

    // Act
    const refused = await merge().catch((error: unknown) => error);

    // Assert
    expect(refused).toMatchObject({ code: C.MOVE_CONFLICT });
    expect(countsOf(recorded, M.merges)).toEqual([[{ outcome: `refused:${C.MOVE_CONFLICT}` }, 1]]);
  });

  it('lets any other error through unchanged and counts nothing', async () => {
    // Arrange
    const { act, failure, recorded } = failingWith('23505');

    // Act
    const refused = await act().catch((error: unknown) => error);

    // Assert
    expect(refused).toBe(failure);
    expect(recorded).toEqual([]);
  });
});
