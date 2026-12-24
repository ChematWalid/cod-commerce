import { createHmac } from 'node:crypto';
import type { TenantScope } from '@cod/shared';
import { Logger } from '@vendure/core';
import type { DeviceVelocityPort, VelocitySubmit } from '../application/ports/device-velocity.port';
import { VELOCITY_KEY_PART, VELOCITY_WINDOW_MS } from '../domain/constants';
import {
  type DeviceVelocity,
  VELOCITY_MAX_KEPT,
  VELOCITY_RETENTION_MS,
  VELOCITY_RULE_WINDOWS,
  type WindowCounts,
} from '../domain/rules/velocity-windows';
import type { OtelSpamSignals } from './spam-signals';
import type { VelocityValkey } from './velocity-valkey';

const MS_PER_SECOND = 1000;
const LOG_CONTEXT = 'SpamVelocity';

/** Per set, the built-in 24 h count comes first, then one count per rule window in their order. */
const windowsOf = ([, ...rule]: readonly number[]): WindowCounts =>
  Object.fromEntries(VELOCITY_RULE_WINDOWS.map(({ id }, index) => [id, rule[index] ?? 0]));

/**
 * {@link DeviceVelocityPort} on Valkey sorted sets (D4503, D4604): per business and device key, the submits, numbers
 * and wilayas scored by time, trimmed to the longest rule window (7 days) and to the newest `VELOCITY_MAX_KEPT` (D4613),
 * and kept that long after the last submit.
 * Each window is a `ZCOUNT` in the same transaction, so the built-in counts stay exactly 24 h. A Valkey fault is
 * logged, counted and answered `null` (fail open): velocity never stops an order. Submit and phone members are keyed
 * HMACs: no phone is stored in Valkey, and a replayed submit lands on its own member.
 */
export class ValkeyDeviceVelocity implements DeviceVelocityPort {
  constructor(
    private readonly valkey: VelocityValkey,
    private readonly appEnv: string,
    private readonly memberKey: string,
    private readonly signals: Pick<OtelSpamSignals, 'velocityUnavailable'>,
  ) {}

  async record(scope: TenantScope, submit: VelocitySubmit): Promise<DeviceVelocity | null> {
    const key = `${this.appEnv}:${VELOCITY_KEY_PART}:${scope.businessId}:${submit.deviceKey}`;
    const at = submit.at.getTime();
    const since = [at - VELOCITY_WINDOW_MS, ...VELOCITY_RULE_WINDOWS.map(({ ms }) => at - ms)];
    try {
      const [submits = [], phones = [], wilayas = []] = await this.valkey.slide(
        [
          { key: `${key}:submits`, member: this.memberOf(scope, submit.submitId) },
          // Not `:phones`, which held raw numbers until issue 575: those sets expire on their own within 7 days.
          { key: `${key}:phone-macs`, member: this.memberOf(scope, submit.phoneE164) },
          { key: `${key}:wilayas`, member: submit.provinceCode },
        ],
        {
          score: at,
          cutoff: at - VELOCITY_RETENTION_MS,
          ttlSeconds: VELOCITY_RETENTION_MS / MS_PER_SECOND,
          since,
          keep: VELOCITY_MAX_KEPT,
        },
      );
      return {
        counts: { submissions24h: submits[0] ?? 0, phones24h: phones[0] ?? 0, wilayas24h: wilayas[0] ?? 0 },
        windows: { device_orders: windowsOf(submits), device_phones: windowsOf(phones) },
      };
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.warn(JSON.stringify({ event: 'spam.velocity.unavailable', errorClass }), LOG_CONTEXT);
      this.signals.velocityUnavailable();
      return null;
    }
  }

  private memberOf({ businessId }: TenantScope, value: string): string {
    const signed = `spam-velocity\n${businessId}\n${value}`;
    return createHmac('sha256', this.memberKey).update(signed).digest('base64url');
  }
}
