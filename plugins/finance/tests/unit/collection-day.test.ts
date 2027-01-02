import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { desk } from '../fakes/collection-desk';

describe('the day a payout was received', () => {
  const JANUARY = new Date('2026-01-31T09:00:00Z');

  it('takes the day the money came for itself, its settled charges and its wallet entry', async () => {
    const { deliver, owes, record, collected, entries, wallets } = desk();
    deliver(7_000);
    owes(200);
    const typedFrom = new Date();

    const { id } = await record({ occurredAt: JANUARY });

    const settled = entries.at(-1);
    expect([collected(id)?.occurredAt, settled?.occurredAt, wallets.entries[0]?.occurredAt]).toEqual([
      ...[JANUARY, JANUARY, JANUARY],
    ]);
    expect(settled?.kind).toBe('settled-by-collection');
    expect(collected(id)?.createdAt.getTime()).toBeGreaterThanOrEqual(typedFrom.getTime());
  });

  it('is of the moment it is saved when no day is given', async () => {
    const { deliver, record, collected } = desk();
    deliver(7_000);

    const { id } = await record();

    expect(collected(id)?.occurredAt).toEqual(collected(id)?.createdAt);
  });

  it('is refused for money still to come, and writes nothing', async () => {
    const { deliver, record, saved } = desk();
    deliver(7_000);

    await expect(record({ occurredAt: new Date(Date.now() + 60_000) })).rejects.toMatchObject({
      code: C.DATE_IN_FUTURE,
    });
    expect(saved.size).toBe(0);
  });
});
