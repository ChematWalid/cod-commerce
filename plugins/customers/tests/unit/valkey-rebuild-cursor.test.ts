import { PlatformJobsPlugin, type PlatformValkey } from '@cod/plugin-platform-jobs';
import { afterEach, describe, expect, it } from 'vitest';
import { ValkeyRebuildCursor } from '../../infrastructure/valkey-rebuild-cursor';

/** A Valkey whose `get`, `set` and `del` keep strings in a map, or answer `undefined` as an outage does. */
function fakeValkey(down = false): { valkey: PlatformValkey; keys: Map<string, string> } {
  const keys = new Map<string, string>();
  const redis = {
    get: (key: string) => Promise.resolve(keys.get(key) ?? null),
    set: (key: string, value: string) => {
      keys.set(key, value);
      return Promise.resolve('OK');
    },
    del: (key: string) => Promise.resolve(Number(keys.delete(key))),
  };
  const run = (command: (r: typeof redis) => Promise<unknown>) => (down ? undefined : command(redis));
  const valkey = { run, runCleanup: run };
  return { valkey: valkey as unknown as PlatformValkey, keys };
}

describe('the rebuild cursor in Valkey', () => {
  afterEach(() => {
    PlatformJobsPlugin.options = undefined;
  });

  it('keeps the last finished business under the environment key, and forgets it on undefined', async () => {
    // Arrange
    PlatformJobsPlugin.options = { appEnv: 'test' } as typeof PlatformJobsPlugin.options;
    const { valkey, keys } = fakeValkey();
    const cursor = new ValkeyRebuildCursor(valkey);

    // Act
    await cursor.set('9501');
    const kept = await cursor.get();
    await cursor.set(undefined);

    // Assert
    expect(kept).toBe('9501');
    expect([...keys.keys()]).toEqual([]);
    expect(await cursor.get()).toBeUndefined();
  });

  it('reads an outage as no place', async () => {
    // Arrange
    PlatformJobsPlugin.options = { appEnv: 'test' } as typeof PlatformJobsPlugin.options;

    // Act
    const place = await new ValkeyRebuildCursor(fakeValkey(true).valkey).get();

    // Assert
    expect(place).toBeUndefined();
  });
});
