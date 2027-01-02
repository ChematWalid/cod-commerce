import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FailFastValkey,
  failFastRedis,
  HUNG_SOCKET_TIMEOUTS,
  OUTAGE_LOG_INTERVAL_MS,
  OUTAGE_RETRY_MS,
  STARTUP_WAIT_MS,
} from '../src/valkey';

const NOTHING_LISTENS_HERE = 'redis://127.0.0.1:1';
const TIMED_OUT = 'Command timed out';

class ScriptedRedis {
  status = 'ready';
  readonly reconnects: boolean[] = [];
  quit = (): Promise<string> => Promise.resolve('OK');
  private readonly listeners = new Map<string, (error: Error) => void>();

  on(event: string, listener: (error: Error) => void): this {
    this.listeners.set(event, listener);
    return this;
  }

  once(event: string, listener: () => void): this {
    return this.on(event, listener);
  }

  emit(event: string, error = new Error('ECONNREFUSED')): void {
    this.listeners.get(event)?.(error);
  }

  disconnect(reconnect = false): void {
    this.reconnects.push(reconnect);
  }
}

describe('FailFastValkey', () => {
  let redis: ScriptedRedis;
  let nowMs: number;
  let logged: string[];
  let valkey: FailFastValkey<Redis>;

  beforeEach(() => {
    redis = new ScriptedRedis();
    nowMs = 0;
    logged = [];
    valkey = new FailFastValkey(redis as unknown as Redis, {
      consequence: 'Valkey unavailable, answering from memory',
      logger: { error: (message) => logged.push(message) },
      now: () => nowMs,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const failWith = (message: string) => (): Promise<never> => Promise.reject(new Error(message));
  const answer = (): Promise<string> => Promise.resolve('PONG');

  it('answers what the command answers', async () => {
    expect(await valkey.run(answer)).toBe('PONG');
  });

  it('does not ask again during the back-off, then asks again', async () => {
    await valkey.run(failWith('down'));
    const command = vi.fn(answer);

    const during = await valkey.run(command);
    nowMs = OUTAGE_RETRY_MS;
    const after = await valkey.run(command);

    expect([during, after]).toEqual([undefined, 'PONG']);
    expect(command).toHaveBeenCalledTimes(1);
  });

  it('runs a command that may not wait for the end of the back-off', async () => {
    await valkey.run(failWith('down'));

    expect(await valkey.runDuringBackOff(answer)).toBe('PONG');
  });

  it('replaces the socket after several timeouts in a row, and for no other error', async () => {
    for (let i = 0; i < HUNG_SOCKET_TIMEOUTS; i += 1) await valkey.runDuringBackOff(failWith('ERR script'));
    const afterOtherErrors = redis.reconnects.length;

    for (let i = 0; i < HUNG_SOCKET_TIMEOUTS; i += 1) await valkey.runDuringBackOff(failWith(TIMED_OUT));

    expect(afterOtherErrors).toBe(0);
    expect(redis.reconnects).toEqual([true]);
  });

  it('counts timeouts afresh after an answer', async () => {
    for (let i = 1; i < HUNG_SOCKET_TIMEOUTS; i += 1) await valkey.runDuringBackOff(failWith(TIMED_OUT));
    await valkey.runDuringBackOff(answer);

    await valkey.runDuringBackOff(failWith(TIMED_OUT));

    expect(redis.reconnects).toEqual([]);
  });

  it('logs an outage once per interval and says how many errors it kept back', async () => {
    redis.emit('error');
    await valkey.runDuringBackOff(failWith('down'));
    redis.emit('error');
    nowMs = OUTAGE_LOG_INTERVAL_MS;

    redis.emit('error');

    expect(logged).toEqual([
      'Valkey unavailable, answering from memory: ECONNREFUSED',
      'Valkey unavailable, answering from memory: ECONNREFUSED (2 more since the last report)',
    ]);
  });

  it('starts without Valkey after a short wait, and at once when Valkey answers', async () => {
    vi.useFakeTimers();
    redis.status = 'connecting';
    const started: string[] = [];
    void valkey.waitForStart().then(() => started.push('waited'));
    await vi.advanceTimersByTimeAsync(STARTUP_WAIT_MS - 1);
    const early = [...started];
    await vi.advanceTimersByTimeAsync(1);

    const connecting = valkey.waitForStart();
    redis.emit('ready');
    await connecting;

    expect([early, started]).toEqual([[], ['waited']]);
  });

  it('says so and forces the socket closed when it does not close cleanly', async () => {
    redis.quit = failWith('connection is closed');

    await valkey.close();

    expect(logged[0]).toContain('on shutdown');
    expect(redis.reconnects).toEqual([false]);
  });
});

describe('failFastRedis', () => {
  it('refuses a command at once while Valkey is down, instead of queueing it', async () => {
    const client = failFastRedis(NOTHING_LISTENS_HERE, { name: 'test', timeoutMs: 250 });
    client.on('error', () => undefined);

    const refused = client.ping();

    await expect(refused).rejects.toThrow();
    client.disconnect();
  });
});
