import { randomUUID } from 'node:crypto';
import { toBusinessId } from '@cod/shared';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { VELOCITY_MAX_KEPT } from '../../domain/rules/velocity-windows';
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
  const valkey = new IoredisVelocityValkey({ redisUrl: TEST_REDIS_URL, appEnv: APP_ENV, memberKey: 'member-key' });
  const velocity = new ValkeyDeviceVelocity(valkey, APP_ENV, 'member-key', { velocityUnavailable: () => undefined });
  const inspector = new Redis(TEST_REDIS_URL);

  // Without an offline queue, a command sent before the client is connected fails open; wait for the connection.
  beforeAll(async () => {
    const warmUp = {
      submitId: 'warm-up',
      deviceKey: randomUUID(),
      phoneE164: '+213555000009',
      provinceCode: '16',
      at: new Date(T0),
    };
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

  it('keeps the built-in counts to 24 h while the 7 d window still counts a 25 h-old submit (D4610 d)', async () => {
    // Arrange
    const deviceKey = randomUUID();
    const submit = (hours: number, phoneE164: string, provinceCode: string) =>
      velocity.record(SCOPE, {
        submitId: String(hours),
        deviceKey,
        phoneE164,
        provinceCode,
        at: new Date(T0 + hours * HOUR_MS),
      });
    await submit(0, '+213555000001', '16');
    await submit(10, '+213555000002', '31');

    // Act
    const counted = await submit(25, '+213555000002', '31');
    const ttl = await inspector.ttl(`${APP_ENV}:spam:velocity:9101:${deviceKey}:phone-macs`);

    // Assert
    expect(counted?.counts).toEqual({ submissions24h: 2, phones24h: 1, wilayas24h: 1 });
    expect(counted?.windows).toEqual({
      device_orders: { '1h': 1, '6h': 1, '24h': 2, '7d': 3 },
      device_phones: { '1h': 1, '6h': 1, '24h': 1, '7d': 2 },
    });
    expect(ttl).toBeGreaterThan(604_000);
  });

  it('forgets a submit older than 7 days', async () => {
    // Arrange
    const deviceKey = randomUUID();
    const submit = (hours: number) =>
      velocity.record(SCOPE, {
        submitId: String(hours),
        deviceKey,
        phoneE164: '+213555000001',
        provinceCode: '16',
        at: new Date(T0 + hours * HOUR_MS),
      });
    await submit(0);

    // Act
    const counted = await submit(169);

    // Assert
    expect(counted?.windows.device_orders['7d']).toBe(1);
    expect(await inspector.zcard(`${APP_ENV}:spam:velocity:9101:${deviceKey}:submits`)).toBe(1);
  });

  it('trims each set to the newest VELOCITY_MAX_KEPT members in the same transaction (D4613)', async () => {
    // Arrange
    const deviceKey = randomUUID();
    const submit = (minute: number) =>
      velocity.record(SCOPE, {
        submitId: String(minute),
        deviceKey,
        phoneE164: `+21355500${String(1000 + minute)}`,
        provinceCode: '16',
        at: new Date(T0 + minute * 60_000),
      });
    for (let minute = 0; minute < VELOCITY_MAX_KEPT + 3; minute += 1) await submit(minute);

    // Act
    const counted = await submit(VELOCITY_MAX_KEPT + 3);
    const key = `${APP_ENV}:spam:velocity:9101:${deviceKey}`;

    // Assert
    expect(await inspector.zcard(`${key}:submits`)).toBe(VELOCITY_MAX_KEPT);
    expect(await inspector.zcard(`${key}:phone-macs`)).toBe(VELOCITY_MAX_KEPT);
    expect((await inspector.zrange(`${key}:phone-macs`, 0, -1)).filter((member) => member.includes('213555'))).toEqual(
      [],
    );
    expect(counted?.counts).toEqual({ submissions24h: VELOCITY_MAX_KEPT, phones24h: VELOCITY_MAX_KEPT, wilayas24h: 1 });
    expect(counted?.windows.device_orders).toEqual({
      '1h': VELOCITY_MAX_KEPT,
      '6h': VELOCITY_MAX_KEPT,
      '24h': VELOCITY_MAX_KEPT,
      '7d': VELOCITY_MAX_KEPT,
    });
  });

  it('answers null instead of throwing when Valkey cannot be reached', async () => {
    // Arrange
    const unreachable = new IoredisVelocityValkey({
      redisUrl: 'redis://127.0.0.1:1',
      appEnv: APP_ENV,
      memberKey: 'member-key',
    });

    // Act
    const counts = await new ValkeyDeviceVelocity(unreachable, APP_ENV, 'member-key', {
      velocityUnavailable: () => undefined,
    }).record(SCOPE, {
      submitId: 'unreachable',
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
