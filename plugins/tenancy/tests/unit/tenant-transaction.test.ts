import { toBusinessId } from '@cod/shared';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { TenantTransaction } from '../../infrastructure/tenant-transaction';

const SCOPE = { businessId: toBusinessId('9') };
const CTX = {} as RequestContext;

function transactions() {
  const told: string[] = [];
  const connection = {
    withTransaction: (ctx: RequestContext, work: (txCtx: RequestContext) => Promise<unknown>) => work(ctx),
    getRepository: () => ({ query: (statement: string) => Promise.resolve(told.push(statement)) }),
  } as unknown as TransactionalConnection;
  const work = () => Promise.resolve(told.push('work'));
  return { told, work, transaction: new TenantTransaction(connection) };
}

describe('a transaction of a business', () => {
  it('carries the business before any work', async () => {
    const { told, work, transaction } = transactions();

    await transaction.run(CTX, SCOPE, work);

    expect(told).toEqual([expect.stringContaining('set_config'), 'work']);
  });

  it('that only reads asks for one moment first, since Postgres takes that before any query alone, and compiles nothing', async () => {
    const { told, work, transaction } = transactions();

    await transaction.snapshot(CTX, SCOPE, work);

    expect(told).toEqual([
      'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY',
      'SET LOCAL jit = off',
      expect.stringContaining('set_config'),
      'work',
    ]);
  });
});
