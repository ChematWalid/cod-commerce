import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { PollTickService } from '../../application/poll-tick.service';

const NOW = new Date('2026-12-24T10:00:00.000Z');
const accountOf = (id: number) => ({ accountId: String(id), businessId: toBusinessId('9'), system: 'ecotrack' });

describe('the poll tick', () => {
  it('adds one poll per account, whatever the number of pages', async () => {
    // Arrange
    const accounts = Array.from({ length: 401 }, (_, index) => accountOf(index + 1));
    const added: string[] = [];
    const service = new PollTickService({
      accounts: {
        pollable: (after, limit) =>
          Promise.resolve(accounts.filter(({ accountId }) => Number(accountId) > Number(after)).slice(0, limit)),
      },
      queue: { add: ({ accountId }) => Promise.resolve(void added.push(accountId)) },
    });

    // Act
    const counts = await service.run(NOW);

    // Assert
    expect(counts).toEqual({ accounts: 401 });
    expect(added).toEqual(accounts.map(({ accountId }) => accountId));
  });
});
