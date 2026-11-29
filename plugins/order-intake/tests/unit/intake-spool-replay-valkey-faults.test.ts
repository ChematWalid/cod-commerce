import { describe, expect, it, vi } from 'vitest';
import { A_CONTEXT } from '../support/recording-ports';
import { A_REPLAY_RUN, aBuyerDraft, ordersIn, spooledWorld } from '../support/spool-ports';

/** What ioredis rejects with when a `noeviction` Valkey is out of memory (#356). */
const outOfMemory = (): Error =>
  Object.assign(new Error("OOM command not allowed when used memory > 'maxmemory'."), { name: 'ReplyError' });

describe('the spool replay when Valkey refuses its bookkeeping (#356)', () => {
  it('keeps every entry whose attempt count is refused, and goes on to the next', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1), aBuyerDraft(2)]);
    world.store.broken = true;
    vi.spyOn(world.spool, 'failedAttempt').mockRejectedValue(outOfMemory());

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report).toMatchObject({ unrecorded: 2, stopped: 0, kept: 0, dead: 0, replayed: 0 });
    expect(await world.spool.length()).toBe(2);
    expect(world.spool.dead.size).toBe(0);
    expect(world.log.errors.join(' ')).toMatch(/1-1 is kept unrecorded.*ReplyError/);
  });

  it('keeps an unreadable entry whose dead-letter move is refused, and replays the good entries behind it', async () => {
    // Arrange
    const world = await spooledWorld([]);
    world.spool.appendRaw(['v', '1', 'e', '{"scope":{}}']);
    const good = await spooledWorld([aBuyerDraft(1)]);
    for (const [id, fields] of good.spool.entries) world.spool.entries.set(`2-${id}`, fields);
    vi.spyOn(world.spool, 'deadLetter').mockRejectedValue(outOfMemory());

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report).toMatchObject({ unrecorded: 1, replayed: 1, stopped: 0, dead: 0 });
    expect(ordersIn(world)).toBe(1);
    expect([...world.spool.entries.keys()]).toEqual(['1-1']);
    expect(world.log.errors.join(' ')).toContain('ReplyError');
  });

  it('places a kept entry exactly once once Valkey takes writes again', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1)]);
    world.store.broken = true;
    const refused = vi.spyOn(world.spool, 'failedAttempt').mockRejectedValueOnce(outOfMemory());
    await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);
    refused.mockRestore();
    world.store.broken = false;

    // Act
    const first = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);
    const second = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(first.replayed).toBe(1);
    expect(second.replayed).toBe(0);
    expect(ordersIn(world)).toBe(1);
    expect(await world.spool.length()).toBe(0);
  });
});
