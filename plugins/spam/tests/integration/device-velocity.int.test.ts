import { randomUUID } from 'node:crypto';
import { toBusinessId } from '@cod/shared';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ValkeyDeviceVelocity } from '../../infrastructure/valkey-device-velocity';
import { IoredisVelocityValkey } from '../../infrastructure/velocity-valkey';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';
/** Its own key prefix per run, so reruns and parallel suites never share counts. */
const APP_ENV = `test-spam-velocity-${randomUUID()}`;
const HOUR_MS = 3_600_000;
const T0 = new Date('2026-12-01T08:00:00Z').getTime();
const SCOPE = { businessId: toBusinessId('9101') };

/** The velocity adapter on the compose Valkey (D4503): real sorted sets, sliding window, TTL and fail-open. */
describe('Valkey device velocity', () => {
  const valkey = new IoredisVelocityValkey({ redisUrl: TEST_REDIS_URL, appEnv: APP_ENV });
  const velocity = new ValkeyDeviceVelocity(valkey, APP_ENV);
  const inspector = new Redis(TEST_REDIS_URL);

  // Without an offline queue, a command sent before the client is connected fails open; wait for the connection.
  beforeAll(async () => {
    const warmUp = { deviceKey: randomUUID(), phoneE164: '+213555000009', provinceCode: '16', at: new Date(T0) };
    await vi.waitFor(async () => {
      expect(await velocity.record(SCOPE, warmUp)).not.toBeNull();
    });
  });

  afterAll(async () => {
    const keys = await inspector.keys(`${APP_ENV}:*`);
    if (keys.length > 0) await inspector.del(...keys);
    inspector.disconnect();
    valkey.onApplicationShutdown();
  });

  it('counts a device over a sliding 24 h and keeps its sets 24 h', async () => {
    // Arrange
    const deviceKey = randomUUID();
    const submit = (hours: number, phoneE164: string, provinceCode: string) =>
      velocity.record(SCOPE, { deviceKey, phoneE164, provinceCode, at: new Date(T0 + hours * HOUR_MS) });
    await submit(0, '+213555000001', '16');
    await submit(10, '+213555000002', '31');

    // Act
    const counts = await submit(25, '+213555000002', '31');
    const ttl = await inspector.ttl(`${APP_ENV}:spam:velocity:9101:${deviceKey}:phones`);

    // Assert
    expect(counts).toEqual({ submissions24h: 2, phones24h: 1, wilayas24h: 1 });
    expect(ttl).toBeGreaterThan(86_000);
  });

  it('answers null instead of throwing when Valkey cannot be reached', async () => {
    // Arrange
    const unreachable = new IoredisVelocityValkey({ redisUrl: 'redis://127.0.0.1:1', appEnv: APP_ENV });

    // Act
    const counts = await new ValkeyDeviceVelocity(unreachable, APP_ENV).record(SCOPE, {
      deviceKey: randomUUID(),
      phoneE164: '+213555000001',
      provinceCode: '16',
      at: new Date(T0),
    });
    unreachable.onApplicationShutdown();

    // Assert
    expect(counts).toBeNull();
  });
});
