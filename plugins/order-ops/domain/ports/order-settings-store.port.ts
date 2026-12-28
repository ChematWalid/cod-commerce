import type { TenantScope } from '@cod/shared';

/** A business's order settings (second-pass.md "Status settings"). */
export interface OrderSettingsRow {
  readonly requireCancelReason: boolean;
  readonly useLabelStatuses: boolean;
  /** Null while the business keeps the default. */
  readonly carrierSilenceDays: number | null;
  /** When "Use suggested reasons" seeded the reasons; null before. */
  readonly suggestedSeededAt: Date | null;
}

/** The business's one settings row; every call reads and writes only `scope.businessId`'s row. */
export interface OrderSettingsStore {
  /** The saved settings, or `DEFAULT_ORDER_SETTINGS` when the business saved none. */
  get(scope: TenantScope): Promise<OrderSettingsRow>;
  /**
   * Saves `patch` over the current settings (the defaults when none are saved). An existing row is locked until the
   * transaction ends. @throws {OrderSettingsConflictError} when a concurrent first save of the business won.
   */
  save(scope: TenantScope, patch: Partial<OrderSettingsRow>): Promise<void>;
}
