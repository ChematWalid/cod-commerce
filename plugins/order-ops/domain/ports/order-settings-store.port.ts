import type { TenantScope } from '@cod/shared';

/** A business's order settings (second-pass.md "Status settings"). */
export interface OrderSettingsRow {
  readonly requireCancelReason: boolean;
  readonly useLabelStatuses: boolean;
  /** When "Use suggested reasons" seeded the reasons; null before. */
  readonly suggestedSeededAt: Date | null;
}

/** The business's one settings row; every call reads and writes only `scope.businessId`'s row. */
export interface OrderSettingsStore {
  /** The saved settings, or `DEFAULT_ORDER_SETTINGS` when the business saved none. */
  get(scope: TenantScope): Promise<OrderSettingsRow>;
  /** Saves `patch` over the current settings (the defaults when none are saved). */
  save(scope: TenantScope, patch: Partial<OrderSettingsRow>): Promise<void>;
}
