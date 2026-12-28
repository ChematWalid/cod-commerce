import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { heldUnitsOfLines } from '../../infrastructure/vendure/held-units';

const ctx = {} as RequestContext;

describe('the units order lines hold', () => {
  it('keeps the sign of a line that sold more than it held, all lines in one read', async () => {
    const query = vi.fn().mockResolvedValue([
      { lineId: '1', held: 2 },
      { lineId: '2', held: -1 },
    ]);
    const connection = { getRepository: () => ({ query }) } as unknown as TransactionalConnection;

    const held = await heldUnitsOfLines(connection, ctx, [1, 2, 3]);

    expect([held.get('1'), held.get('2'), held.get('3')]).toEqual([2, -1, undefined]);
    expect(query).toHaveBeenCalledOnce();
  });

  it('reads nothing for no lines', async () => {
    const connection = {} as TransactionalConnection;

    expect((await heldUnitsOfLines(connection, ctx, [])).size).toBe(0);
  });
});
