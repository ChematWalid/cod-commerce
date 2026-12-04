import type { TenantScope } from '@cod/shared';
import type { VelocityCounts } from '../../domain/held-device';

/** One storefront submit as velocity counts it. */
export interface VelocitySubmit {
  readonly deviceKey: string;
  readonly phoneE164: string;
  readonly provinceCode: string;
  readonly at: Date;
}

/** Counts a business's submits per device over a sliding 24 h (D4503). */
export interface DeviceVelocityPort {
  /**
   * Records `submit` and answers its device's counts with it included; `null` when the counts are unavailable (already
   * logged), so the submit is weighed without them and never blocked (fail open).
   */
  record(scope: TenantScope, submit: VelocitySubmit): Promise<VelocityCounts | null>;
}

/** Injection token of the {@link DeviceVelocityPort}. */
export const DEVICE_VELOCITY: unique symbol = Symbol('DeviceVelocityPort');
