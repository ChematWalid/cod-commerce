import { toBusinessId, toStoreId } from '@cod/shared';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type VisitorHit, visitorHitOf } from '../../domain/visitor';
import { visitorFieldsOf } from '../../domain/visitor-codec';
import { LIVE_KEY_EXPIRE_SECONDS, LIVE_TTL_SECONDS } from '../../domain/visitor-constants';
import type { OrderIntakePluginOptions } from '../../infrastructure/plugin-options';
import { ValkeyVisitorBuffer } from '../../infrastructure/valkey-visitor-buffer';
import { FakeVisitorValkey } from '../fakes/fake-visitor-valkey';

const OPTIONS: OrderIntakePluginOptions = { redisUrl: 'redis://unit.invalid:6379', appEnv: 'unit' };
const NO_DROPS = { dropped: () => undefined };
const STORE_A = '4200000000000000001';
const STORE_B = '4200000000000000002';
const STREAM = 'unit:visitors:beacon';
const NOW = new Date('2026-11-29T10:00:00.000Z');
const SECOND_MS = 1000;

const aHit = (deviceId: string, overrides: Partial<VisitorHit> = {}): VisitorHit => ({
  kind: 'beacon',
  businessId: '4100000000000000001',
  storeId: STORE_A,
  deviceId,
  path: '/product/kaftan',
  referrer: null,
  attribution: null,
  occurredAt: NOW,
  ...overrides,
});

const device = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function aBuffer(): { buffer: ValkeyVisitorBuffer; valkey: FakeVisitorValkey } {
  const valkey = new FakeVisitorValkey();
  return { buffer: new ValkeyVisitorBuffer(valkey, OPTIONS, NO_DROPS), valkey };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the Valkey visitor buffer (D3417, D3423)', () => {
  it('counts each device of a store once, however many beacons it sent', async () => {
    // Arrange
    const { buffer } = aBuffer();
    await buffer.record(aHit(device(1)));
    await buffer.record(aHit(device(1), { kind: 'track' }));
    await buffer.record(aHit(device(2)));

    // Act
    const visitors = await buffer.count(STORE_A, NOW);

    // Assert
    expect(visitors).toBe(2);
  });

  it("never counts another store's devices", async () => {
    // Arrange
    const { buffer } = aBuffer();
    await buffer.record(aHit(device(1)));
    await buffer.record(aHit(device(2), { storeId: STORE_B }));

    // Act
    const counts = [await buffer.count(STORE_A, NOW), await buffer.count(STORE_B, NOW)];

    // Assert
    expect(counts).toEqual([1, 1]);
  });

  it('drops a device from the count once its last hit is older than the live window', async () => {
    // Arrange
    const { buffer, valkey } = aBuffer();
    const stale = new Date(NOW.getTime() - (LIVE_TTL_SECONDS + 1) * SECOND_MS);
    await buffer.record(aHit(device(1), { occurredAt: stale }));
    await buffer.record(aHit(device(2)));

    // Act
    const visitors = await buffer.count(STORE_A, NOW);

    // Assert
    expect(visitors).toBe(1);
    expect([...(valkey.sets.get(`unit:live:${STORE_A}`)?.keys() ?? [])]).toEqual([device(2)]);
  });

  it("keys the live set by environment and store, scores it by the hit's epoch ms and lets it expire", async () => {
    // Arrange
    const { buffer, valkey } = aBuffer();

    // Act
    await buffer.record(aHit(device(1)));

    // Assert
    expect(valkey.sets.get(`unit:live:${STORE_A}`)?.get(device(1))).toBe(NOW.getTime());
    expect(valkey.expiries.get(`unit:live:${STORE_A}`)).toBe(LIVE_KEY_EXPIRE_SECONDS);
  });

  it('appends page views to the stream, never beacons, and reads the oldest back as hits', async () => {
    // Arrange
    const { buffer, valkey } = aBuffer();
    const track = aHit(device(1), {
      kind: 'track',
      referrer: 'https://ads.example/',
      attribution: { utmSource: 'fb' },
    });
    await buffer.record(track);
    await buffer.record(aHit(device(2)));
    await buffer.record(aHit(device(3), { kind: 'track' }));

    // Act
    const oldest = await buffer.oldest(1, null);

    // Assert
    expect(valkey.streams.get(STREAM)).toHaveLength(2);
    expect(oldest).toEqual([{ streamId: expect.any(String) as string, hit: track }]);
  });

  it('drops members older than the live window on every write, whether or not anyone reads', async () => {
    // Arrange
    const { buffer, valkey } = aBuffer();
    const stale = new Date(NOW.getTime() - (LIVE_TTL_SECONDS + 1) * SECOND_MS);
    await buffer.record(aHit(device(1), { occurredAt: stale }));

    // Act
    await buffer.record(aHit(device(2)));

    // Assert
    expect([...(valkey.sets.get(`unit:live:${STORE_A}`)?.keys() ?? [])]).toEqual([device(2)]);
  });

  it('counts two case variants of one device id once', async () => {
    // Arrange
    const { buffer } = aBuffer();
    const id = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const scope = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId(STORE_A) };
    for (const kind of ['beacon', 'track'] as const) {
      for (const deviceId of [id, id.toUpperCase()]) {
        await buffer.record(visitorHitOf(kind, scope, { deviceId, path: '/' }, NOW));
      }
    }

    // Act
    const visitors = await buffer.count(STORE_A, NOW);

    // Assert
    expect(visitors).toBe(1);
  });

  it('answers an entry it cannot read back as a visit without a hit, so the flush can delete it', async () => {
    // Arrange
    const { buffer, valkey } = aBuffer();
    valkey.streams.set(STREAM, [['1-1', ['k', 'beacon', 'b', 'not-an-id']]]);

    // Act
    const oldest = await buffer.oldest(10, null);

    // Assert
    expect(oldest).toEqual([{ streamId: '1-1', hit: null }]);
  });

  it('removes the given entries and nothing else', async () => {
    // Arrange
    const { buffer, valkey } = aBuffer();
    valkey.streams.set(STREAM, [
      ['1-1', visitorFieldsOf(aHit(device(1)))],
      ['1-2', visitorFieldsOf(aHit(device(2)))],
    ]);

    // Act
    await buffer.remove(['1-1']);
    await buffer.remove([]);

    // Assert
    expect(valkey.streams.get(STREAM)?.map(([id]) => id)).toEqual(['1-2']);
  });

  it('drops a hit without throwing while Valkey is down, and warns once a minute without the device', async () => {
    // Arrange
    const { buffer, valkey } = aBuffer();
    valkey.down = true;
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const debug = vi.spyOn(Logger, 'debug').mockImplementation(() => undefined);

    // Act
    await buffer.record(aHit(device(1)));
    await buffer.record(aHit(device(2), { occurredAt: new Date(NOW.getTime() + SECOND_MS) }));

    // Assert
    expect(warn).toHaveBeenCalledTimes(1);
    // The memory guard's own failed read is logged apart; the dropped hits warn once, then go to debug.
    expect(debug.mock.calls.filter(([message]) => message.includes('the hit is dropped'))).toHaveLength(1);
    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toContain(STORE_A);
    expect(message).not.toContain(device(1));
  });

  it('lets a read fail while Valkey is down, so the snapshot and the flush report it', async () => {
    // Arrange
    const { buffer, valkey } = aBuffer();
    valkey.down = true;

    // Act
    const reads = [buffer.count(STORE_A, NOW), buffer.oldest(1, null)];

    // Assert
    for (const read of reads) await expect(read).rejects.toThrow();
  });
});
