import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import type { ActionReachPort } from '../../application/action-caller';
import type { OrderMergeService } from '../../application/merge/order-merge.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderEditRefusedError } from '../../domain/edit/errors';
import type { ActionStores } from '../../api/action-stores';
import { OrderMerges } from '../../api/merge/order-merges';
import { recordingSignals } from '../fakes/recording-order-signals';

const ctx = {} as RequestContext;
const reach = { reachOf: () => Promise.resolve({ storeIds: ['1'] }) } as unknown as ActionReachPort<RequestContext>;
const stores = {
  run: (_ctx: RequestContext, _permission: string, work: (caller: unknown) => Promise<unknown>) =>
    work({ scope: {}, storeIds: ['1'] }),
} as unknown as ActionStores;

/** The handler over a merge that fails with a Postgres error of SQLSTATE `code`. */
const failingWith = (code: string) => {
  const failure = Object.assign(new Error('query failed'), { driverError: { code } });
  const merges = { merge: () => Promise.reject(failure) } as unknown as OrderMergeService;
  return { handler: new OrderMerges(merges, stores, reach, recordingSignals().signals), failure };
};

describe('the merge handler on a lock conflict (issue 529 item 3)', () => {
  it.each(['40P01', '55P03', '40001'])('answers the retryable move conflict for SQLSTATE %s', async (code) => {
    // Arrange
    const { handler } = failingWith(code);

    // Act
    const refused = await handler.merge(ctx, '10').catch((error: unknown) => error);

    // Assert
    expect(refused).toBeInstanceOf(OrderEditRefusedError);
    expect((refused as OrderEditRefusedError).code).toBe(C.MOVE_CONFLICT);
  });

  it('lets any other database error through', async () => {
    // Arrange
    const { handler, failure } = failingWith('23505');

    // Act
    const refused = await handler.merge(ctx, '10').catch((error: unknown) => error);

    // Assert
    expect(refused).toBe(failure);
  });
});
