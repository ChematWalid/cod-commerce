import { TransactionalConnection, type Injector } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { accountTokenPurgeTask } from '../../infrastructure/account-token-purge.task';

describe('account-token-purge (#572)', () => {
  it('records its heartbeat after a run, so a stall can alert', async () => {
    // Arrange
    const builder = { delete: () => builder, where: () => builder, execute: () => Promise.resolve({ affected: 2 }) };
    const recordSuccess = vi.fn(() => Promise.resolve());
    const connection = { rawConnection: { getRepository: () => ({ createQueryBuilder: () => builder }) } };
    const injector = {
      get: (token: unknown) =>
        token === TransactionalConnection
          ? connection
          : { now: () => Date.parse('2026-12-24T03:00:00Z'), recordSuccess },
    } as unknown as Injector;

    // Act
    const result: unknown = await accountTokenPurgeTask.options.execute({ injector } as never);

    // Assert
    expect(result).toEqual({ deleted: 2 });
    expect(recordSuccess).toHaveBeenCalledWith('account-token-purge', new Date('2026-12-24T03:00:00Z'));
  });
});
