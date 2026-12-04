import { toBusinessId } from '@cod/shared';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VelocitySubmit } from '../../application/ports/device-velocity.port';
import { ValkeyDeviceVelocity } from '../../infrastructure/valkey-device-velocity';
import { FakeVelocityValkey } from '../fakes/fake-velocity-valkey';

const HOUR_MS = 3_600_000;
const T0 = new Date('2026-12-01T08:00:00Z');
const A = { businessId: toBusinessId('9101') };
const B = { businessId: toBusinessId('9102') };
const DEVICE = '0b6f4c1e-7d1a-4c55-9a43-5f2a3c0e9b11';

const submitAt = (hoursLater: number, phone = '+213555123456', provinceCode = '16'): VelocitySubmit => ({
  deviceKey: DEVICE,
  phoneE164: phone,
  provinceCode,
  at: new Date(T0.getTime() + hoursLater * HOUR_MS),
});

const velocityOn = (valkey: FakeVelocityValkey) => new ValkeyDeviceVelocity(valkey, 'test');

describe('device velocity (D4503)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts the submits, distinct numbers and distinct wilayas of a device, this submit included', async () => {
    // Arrange
    const velocity = velocityOn(new FakeVelocityValkey());
    await velocity.record(A, submitAt(0, '+213555000001', '16'));
    await velocity.record(A, submitAt(1, '+213555000002', '31'));

    // Act
    const counts = await velocity.record(A, submitAt(2, '+213555000001', '16'));

    // Assert
    expect(counts?.counts).toEqual({ submissions24h: 3, phones24h: 2, wilayas24h: 2 });
  });

  it('counts the submits and numbers of each rule window from 1 h to 7 days (D4604)', async () => {
    // Arrange
    const velocity = velocityOn(new FakeVelocityValkey());
    await velocity.record(A, submitAt(0, '+213555000001'));
    await velocity.record(A, submitAt(100, '+213555000002'));
    await velocity.record(A, submitAt(166, '+213555000003'));
    await velocity.record(A, submitAt(169.5, '+213555000003'));

    // Act
    const counts = await velocity.record(A, submitAt(170, '+213555000004'));

    // Assert
    expect(counts?.windows).toEqual({
      device_orders: { '1h': 2, '6h': 3, '24h': 3, '7d': 4 },
      device_phones: { '1h': 2, '6h': 2, '24h': 2, '7d': 3 },
    });
    expect(counts?.counts).toEqual({ submissions24h: 3, phones24h: 2, wilayas24h: 1 });
  });

  it('forgets what is older than 24 hours, sliding', async () => {
    // Arrange
    const velocity = velocityOn(new FakeVelocityValkey());
    await velocity.record(A, submitAt(0, '+213555000001', '16'));
    await velocity.record(A, submitAt(10, '+213555000002', '31'));

    // Act
    const counts = await velocity.record(A, submitAt(25, '+213555000003', '31'));

    // Assert
    expect(counts?.counts).toEqual({ submissions24h: 2, phones24h: 2, wilayas24h: 1 });
  });

  it("never counts business A's submits for the same device in business B", async () => {
    // Arrange
    const velocity = velocityOn(new FakeVelocityValkey());
    await velocity.record(A, submitAt(0));
    await velocity.record(A, submitAt(1));

    // Act
    const counts = await velocity.record(B, submitAt(2));

    // Assert
    expect(counts?.counts).toEqual({ submissions24h: 1, phones24h: 1, wilayas24h: 1 });
    expect(counts?.windows.device_orders['7d']).toBe(1);
  });

  it('keeps each set 7 days after its last submit, the longest rule window', async () => {
    // Arrange
    const valkey = new FakeVelocityValkey();

    // Act
    await velocityOn(valkey).record(A, submitAt(0));

    // Assert
    expect([...valkey.expiries.values()]).toEqual([604_800, 604_800, 604_800]);
    expect([...valkey.expiries.keys()].every((key) => key.startsWith(`test:spam:velocity:9101:${DEVICE}:`))).toBe(true);
  });

  it('fails open: no counts and a logged warning when Valkey is down, never a throw', async () => {
    // Arrange
    const valkey = new FakeVelocityValkey();
    valkey.down = true;
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    const counts = await velocityOn(valkey).record(A, submitAt(0));

    // Assert
    expect(counts).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('spam.velocity.unavailable'), 'SpamVelocity');
  });
});
