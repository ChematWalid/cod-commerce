import { describe, expect, it, vi } from 'vitest';
import { A_CONTEXT } from '../support/recording-ports';
import { A_REPLAY_RUN, aBuyerDraft, spooledWorld } from '../support/spool-ports';

/** What ioredis rejects with when a `noeviction` Valkey is out of memory (#356). */
const outOfMemory = (): Error =>
  Object.assign(new Error("OOM command not allowed when used memory > 'maxmemory'."), { name: 'ReplyError' });

describe('the spool replay when Valkey refuses its bookkeeping (#356)', () => {
  it('stops the run cleanly and keeps the entry when the attempt count is refused', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1), aBuyerDraft(2)]);
    world.store.broken = true;
    vi.spyOn(world.spool, 'failedAttempt').mockRejectedValue(outOfMemory());

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report).toMatchObject({ stopped: 1, kept: 0, dead: 0, replayed: 0 });
    expect(await world.spool.length()).toBe(2);
    expect(world.spool.dead.size).toBe(0);
    expect(world.log.errors.join(' ')).toMatch(/1-1.*ReplyError/);
  });

  it('stops the run cleanly and keeps an unreadable entry when the dead-letter move is refused', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1)]);
    world.spool.entries.clear();
    world.spool.appendRaw(['v', '1', 'e', '{"scope":{}}']);
    vi.spyOn(world.spool, 'deadLetter').mockRejectedValue(outOfMemory());

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report).toMatchObject({ stopped: 1, dead: 0 });
    expect(await world.spool.length()).toBe(1);
    expect(world.log.errors.join(' ')).toContain('ReplyError');
  });

  it('replays the kept entries once Valkey takes writes again', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1)]);
    world.store.broken = true;
    const refused = vi.spyOn(world.spool, 'failedAttempt').mockRejectedValueOnce(outOfMemory());
    await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);
    refused.mockRestore();
    world.store.broken = false;

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.replayed).toBe(1);
    expect(await world.spool.length()).toBe(0);
  });
});
