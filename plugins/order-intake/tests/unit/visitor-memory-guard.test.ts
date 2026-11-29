import { describe, expect, it } from 'vitest';
import { memoryRatioOf } from '../../domain/valkey-memory';
import type { VisitorDropReason } from '../../domain/ports/visitor.port';
import type { VisitorHit } from '../../domain/visitor';
import { VISITOR_MEMORY_CHECK_INTERVAL_MS, VISITOR_SHED_MEMORY_RATIO } from '../../domain/visitor-constants';
import { ValkeyVisitorBuffer } from '../../infrastructure/valkey-visitor-buffer';
import { FakeVisitorValkey } from '../fakes/fake-visitor-valkey';

const OPTIONS = { redisUrl: 'redis://unit.invalid:6379', appEnv: 'unit' };
const STREAM = 'unit:visitors:beacon';
const NOW = new Date('2026-11-29T10:00:00.000Z');
const MAX = 1_073_741_824;

const infoAt = (ratio: number): string =>
  `# Memory\r\nused_memory:${String(Math.round(MAX * ratio))}\r\nused_memory_human:1M\r\nmaxmemory:${String(MAX)}\r\n`;

const aTrack = (n: number, at: Date = NOW): VisitorHit => ({
  kind: 'track',
  businessId: '4100000000000000001',
  storeId: '4200000000000000001',
  deviceId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  path: '/',
  referrer: null,
  attribution: null,
  occurredAt: at,
});

function aBuffer() {
  const valkey = new FakeVisitorValkey();
  const drops: VisitorDropReason[] = [];
  const meter = {
    dropped: (reason: VisitorDropReason, count: number) => drops.push(...Array<VisitorDropReason>(count).fill(reason)),
  };
  return { buffer: new ValkeyVisitorBuffer(valkey, OPTIONS, meter), valkey, drops };
}

describe('the visitor memory guard (#356)', () => {
  it('reads used_memory over maxmemory, and no ratio when maxmemory is unlimited', () => {
    // Assert
    expect(memoryRatioOf(infoAt(0.25))).toBeCloseTo(0.25);
    expect(memoryRatioOf('# Memory\r\nused_memory:10\r\nmaxmemory:0\r\n')).toBeNull();
  });

  it('writes nothing for a hit while Valkey is above the shed ratio, and counts it dropped', async () => {
    // Arrange
    const { buffer, valkey, drops } = aBuffer();
    valkey.memoryInfo = infoAt(VISITOR_SHED_MEMORY_RATIO + 0.01);

    // Act
    await buffer.record(aTrack(1));

    // Assert
    expect(valkey.streams.get(STREAM) ?? []).toEqual([]);
    expect(valkey.sets.size).toBe(0);
    expect(drops).toEqual(['memory']);
  });

  it('reads INFO memory once per interval, however many hits arrive', async () => {
    // Arrange
    const { buffer, valkey } = aBuffer();

    // Act
    await Promise.all([1, 2, 3].map((n) => buffer.record(aTrack(n))));
    await buffer.record(aTrack(4, new Date(NOW.getTime() + VISITOR_MEMORY_CHECK_INTERVAL_MS - 1)));

    // Assert
    expect(valkey.infoReads).toBe(1);
    expect(valkey.streams.get(STREAM)).toHaveLength(4);
  });

  it('writes again once a later reading is below the ratio', async () => {
    // Arrange
    const { buffer, valkey, drops } = aBuffer();
    valkey.memoryInfo = infoAt(0.9);
    await buffer.record(aTrack(1));
    valkey.memoryInfo = infoAt(0.1);

    // Act
    await buffer.record(aTrack(2, new Date(NOW.getTime() + VISITOR_MEMORY_CHECK_INTERVAL_MS)));

    // Assert
    expect(valkey.streams.get(STREAM)).toHaveLength(1);
    expect(drops).toEqual(['memory']);
  });
});
