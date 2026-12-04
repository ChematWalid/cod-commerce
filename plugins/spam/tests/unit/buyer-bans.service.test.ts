import { type TenantScope, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { BuyerBans } from '../../application/buyer-bans.service';
import type { SpamBlockStore } from '../../application/ports/spam-blocks.port';
import { SpamEntryExistsError } from '../../domain/errors';
import type { BlockTarget, SpamBlockRow } from '../../domain/spam-block';

const SCOPE: TenantScope = { businessId: toBusinessId('9101') };
const PHONE: BlockTarget = { kind: 'phone', value: '+213555000411' };

/** An in-memory block list and the events written; `raceOnInsert` makes the next insert lose to a concurrent ban. */
function world(options: { raceOnInsert?: boolean } = {}) {
  const rows: SpamBlockRow[] = [];
  const events: string[] = [];
  let next = 1;
  let race = options.raceOnInsert === true;
  const blocks: SpamBlockStore = {
    find: (_scope, target) =>
      Promise.resolve(rows.find((row) => row.kind === target.kind && row.value === target.value) ?? null),
    findById: (_scope, id) => Promise.resolve(rows.find((row) => row.id === id) ?? null),
    insert: (_scope, block) => {
      const row = { ...block, id: String(next++), createdAt: new Date() };
      rows.push(row);
      if (!race) return Promise.resolve(row);
      race = false;
      return Promise.reject(new SpamEntryExistsError());
    },
    delete: (_scope, id) => {
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) rows.splice(index, 1);
      return Promise.resolve(index >= 0);
    },
    list: () => Promise.resolve(rows),
  };
  const bans = new BuyerBans({
    blocks,
    transactions: { run: (scope, work) => work(scope) },
    events: {
      banned: (_scope, block) => {
        events.push(`banned:${block.id}`);
        return Promise.resolve();
      },
      unbanned: (_scope, block) => {
        events.push(`unbanned:${block.id}`);
        return Promise.resolve();
      },
    },
  });
  return { bans, rows, events };
}

describe('buyer bans (D4506, D4511)', () => {
  it('bans once: a repeat keeps the row and writes no second event', async () => {
    // Arrange
    const { bans, rows, events } = world();

    // Act
    const first = await bans.ban(SCOPE, PHONE, 'fake_orders');
    const repeat = await bans.ban(SCOPE, PHONE, 'abusive');

    // Assert
    expect([first.created, repeat.created]).toEqual([true, false]);
    expect(rows).toHaveLength(1);
    expect(repeat.block.reason).toBe('fake_orders');
    expect(events).toEqual(['banned:1']);
  });

  it('answers the concurrent winner when the unique index refuses the insert', async () => {
    // Arrange
    const { bans, events } = world({ raceOnInsert: true });

    // Act
    const outcome = await bans.ban(SCOPE, PHONE, 'fake_orders');

    // Assert
    expect(outcome.created).toBe(false);
    expect(events).toEqual([]);
  });

  it('unbans once: a second unban finds nothing and writes no event', async () => {
    // Arrange
    const { bans, events } = world();
    await bans.ban(SCOPE, PHONE, 'fake_orders');

    // Act
    const first = await bans.unban(SCOPE, PHONE);
    const repeat = await bans.unban(SCOPE, PHONE);
    const unknownId = await bans.unbanById(SCOPE, '99');

    // Assert
    expect(first?.value).toBe(PHONE.value);
    expect([repeat, unknownId]).toEqual([null, null]);
    expect(events).toEqual(['banned:1', 'unbanned:1']);
  });
});
