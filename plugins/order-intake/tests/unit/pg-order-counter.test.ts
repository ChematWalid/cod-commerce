import { toBusinessId, toSnowflake, toStoreId } from '@cod/shared';
import { Logger, type TransactionalConnection } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { PgOrderCounter } from '../../infrastructure/pg-order-counter';

const SCOPE = { businessId: toBusinessId('7'), storeId: toStoreId('8') };
const CTX = asOperationContext({});

/** A connection whose raw statements are recorded; a decrement matches `dropped` rows. */
function counterOver(dropped: number) {
  const statements: { sql: string; status: unknown }[] = [];
  const query = vi.fn((sql: string, parameters: unknown[]) => {
    const isDrop = sql.startsWith('UPDATE');
    statements.push({ sql: isDrop ? 'drop' : 'bump', status: parameters[isDrop ? 2 : 3] });
    return Promise.resolve(isDrop ? [[], dropped] : []);
  });
  const connection = { getRepository: () => ({ query }) } as unknown as TransactionalConnection;
  const counter = new PgOrderCounter(connection, { next: () => toSnowflake('1') });
  return { counter, statements };
}

describe('order counter move', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('locks the two counter rows in byte order of their status, whichever way the order moves', async () => {
    // Arrange
    const forward = counterOver(1);
    const back = counterOver(1);

    // Act
    await forward.counter.move(CTX, SCOPE, 'Pending', 'Confirmed');
    await back.counter.move(CTX, SCOPE, 'Confirmed', 'Pending');

    // Assert
    expect(forward.statements).toEqual([
      { sql: 'bump', status: 'Confirmed' },
      { sql: 'drop', status: 'Pending' },
    ]);
    expect(back.statements).toEqual([
      { sql: 'drop', status: 'Confirmed' },
      { sql: 'bump', status: 'Pending' },
    ]);
  });

  it('warns with the business, store and status when the decrement finds no counted order', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const { counter } = counterOver(0);

    // Act
    await counter.move(CTX, SCOPE, 'Pending', 'Confirmed');

    // Assert
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toEqual(expect.stringContaining('business 7, store 8, status Pending'));
  });

  it('stays quiet when the decrement counts the order out', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const { counter } = counterOver(1);

    // Act
    await counter.move(CTX, SCOPE, 'Pending', 'Confirmed');

    // Assert
    expect(warn).not.toHaveBeenCalled();
  });
});
