import { afterAll, describe, expect, it } from 'vitest';
import { ValkeyReplayGuard } from '../../infrastructure/valkey-replay-guard';

// Port 1 is never a Valkey: every command fails at once (no offline queue), as during an outage.
const unreachable = new ValkeyReplayGuard({ redisUrl: 'redis://127.0.0.1:1', appEnv: 'test-inflight-down' });

afterAll(() => {
  unreachable.onApplicationShutdown();
});

describe('the in-flight marker with Valkey down (#334, D4508)', () => {
  it('fails open: marking and leaving never throw and no twin is ever seen, so the copy is held as before', async () => {
    // Arrange
    const quoteHash = 'a'.repeat(64);
    const deviceId = '9c8e1d2a-3b4c-4d5e-8f6a-0b7f3c1e6a2d';

    // Act
    await unreachable.enter(quoteHash, deviceId);
    const twin = await unreachable.twinInFlight(quoteHash, deviceId);
    await unreachable.leave(quoteHash, deviceId);

    // Assert
    expect(twin).toBe(false);
  });
});
