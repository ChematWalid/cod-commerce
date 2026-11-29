import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PURGE_CURSOR_TTL_SECONDS } from '../../domain/purge-constants';
import { ValkeyPurgeCursor } from '../../infrastructure/valkey-purge-cursor';
import { FakeVisitorValkey } from '../fakes/fake-visitor-valkey';

const OPTIONS = { redisUrl: 'redis://unit.invalid:6379', appEnv: 'unit' };
const KEY = 'unit:purge-cursor:a-purge';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the Valkey purge cursor (#357)', () => {
  it('remembers where a run stopped, with an expiry, and forgets it after a full lap', async () => {
    // Arrange
    const valkey = new FakeVisitorValkey();
    const cursor = new ValkeyPurgeCursor(valkey, OPTIONS);

    // Act
    await cursor.write('a-purge', '4100000000000000007');
    const stopped = await cursor.read('a-purge');
    await cursor.write('a-purge', null);

    // Assert
    expect(stopped).toBe('4100000000000000007');
    expect(valkey.expiries.get(KEY)).toBe(PURGE_CURSOR_TTL_SECONDS);
    expect(await cursor.read('a-purge')).toBeNull();
  });

  it('starts at the first business and logs a warning when Valkey is down, never failing the purge', async () => {
    // Arrange
    const valkey = new FakeVisitorValkey();
    valkey.down = true;
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const cursor = new ValkeyPurgeCursor(valkey, OPTIONS);

    // Act
    const read = await cursor.read('a-purge');
    await cursor.write('a-purge', '41');

    // Assert
    expect(read).toBeNull();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('starts at the first business and warns when the stored cursor is not a business id', async () => {
    // Arrange
    const valkey = new FakeVisitorValkey();
    valkey.strings.set(KEY, '41; DROP');
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    const read = await new ValkeyPurgeCursor(valkey, OPTIONS).read('a-purge');

    // Assert
    expect(read).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
