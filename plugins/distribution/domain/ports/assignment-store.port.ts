import type { AssignmentRuleView, AssignmentSettings, TenantScope } from '@cod/shared';

/** A business's saved settings and the in-turn pointer the pick keeps beside them. */
export interface StoredAssignmentSettings {
  readonly settings: AssignmentSettings;
  /** The administrator who got the last in-turn order, or null. */
  readonly turnPointer: string | null;
}

/** Distribution's own tables of one business, as a pick reads and writes them (D4405, D4406, D4410). */
export interface AssignmentStore {
  /** Serialises the business's picks until the caller's transaction ends; never after an order row lock (m9). */
  lockBusiness(scope: TenantScope): Promise<void>;
  /**
   * The saved settings, or null when the business saved none.
   *
   * @throws {AssignmentSettingsInvalidError} when the stored row no longer parses.
   */
  settingsOf(scope: TenantScope): Promise<StoredAssignmentSettings | null>;
  savePointer(scope: TenantScope, administratorId: string | null): Promise<void>;
  rulesOf(scope: TenantScope): Promise<readonly AssignmentRuleView[]>;
}
