import { randomUUID } from 'node:crypto';
import type { TenantScope } from '@cod/shared';
import { Logger } from '@vendure/core';
import type { DeviceVelocityPort, VelocitySubmit } from '../application/ports/device-velocity.port';
import { VELOCITY_KEY_PART, VELOCITY_WINDOW_MS } from '../domain/constants';
import type { VelocityCounts } from '../domain/held-device';
import type { VelocityValkey } from './velocity-valkey';

const MS_PER_SECOND = 1000;
const LOG_CONTEXT = 'SpamVelocity';

/**
 * {@link DeviceVelocityPort} on Valkey sorted sets (D4503): per business and device key, the submits, numbers and
 * wilayas scored by time, trimmed to the last 24 h and kept 24 h after the last submit. A Valkey fault is logged and
 * answered `null` (fail open): velocity never stops an order.
 */
export class ValkeyDeviceVelocity implements DeviceVelocityPort {
  constructor(
    private readonly valkey: VelocityValkey,
    private readonly appEnv: string,
  ) {}

  async record(scope: TenantScope, submit: VelocitySubmit): Promise<VelocityCounts | null> {
    const key = `${this.appEnv}:${VELOCITY_KEY_PART}:${scope.businessId}:${submit.deviceKey}`;
    const at = submit.at.getTime();
    try {
      const [submissions24h = 0, phones24h = 0, wilayas24h = 0] = await this.valkey.slide(
        [
          { key: `${key}:submits`, member: `${String(at)}:${randomUUID()}` },
          { key: `${key}:phones`, member: submit.phoneE164 },
          { key: `${key}:wilayas`, member: submit.provinceCode },
        ],
        at,
        at - VELOCITY_WINDOW_MS,
        VELOCITY_WINDOW_MS / MS_PER_SECOND,
      );
      return { submissions24h, phones24h, wilayas24h };
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.warn(JSON.stringify({ event: 'spam.velocity.unavailable', errorClass }), LOG_CONTEXT);
      return null;
    }
  }
}
