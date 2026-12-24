import type { TenantScope } from '@cod/shared';
import type { DeviceVelocity } from '../../domain/rules/velocity-windows';

/** One storefront submit as velocity counts it. */
export interface VelocitySubmit {
  /** What makes this submit itself (its quote token): a spool replay of it counts once. */
  readonly submitId: string;
  readonly deviceKey: string;
  readonly phoneE164: string;
  readonly provinceCode: string;
  readonly at: Date;
}

/** Counts a business's submits per device: the built-in sliding 24 h (D4503) and each rule window (D4604). */
export interface DeviceVelocityPort {
  /**
   * Records `submit` and answers its device's counts with it included; `null` when the counts are unavailable (already
   * logged), so the submit is weighed without them and never blocked (fail open).
   */
  record(scope: TenantScope, submit: VelocitySubmit): Promise<DeviceVelocity | null>;
}

/** Injection token of the {@link DeviceVelocityPort}. */
export const DEVICE_VELOCITY: unique symbol = Symbol('DeviceVelocityPort');
