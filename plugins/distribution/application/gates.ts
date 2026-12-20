import type { TenantScope } from '@cod/shared';

/**
 * The business-wide settings gate (D4401, D4113/D4120): a write needs `store.settings.edit` on every live store of the
 * business and runs in one tenant transaction with its activity row. `C` is the API surface's request context.
 */
export interface SettingsWriteGate<C> {
  /** @throws a forbidden error when a live store of the business does not hold `store.settings.edit`. */
  write<T>(ctx: C, work: (scope: TenantScope) => Promise<T>): Promise<T>;
}

/** The injection token of the {@link SettingsWriteGate}. */
export const SETTINGS_WRITE_GATE = Symbol('SETTINGS_WRITE_GATE');
