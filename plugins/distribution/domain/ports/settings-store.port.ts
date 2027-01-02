import type { AssignmentSettings, TenantScope } from '@cod/shared';
import type { StoredAssignmentSettings } from './assignment-store.port';

export interface SavedSettings extends StoredAssignmentSettings {
  readonly updatedAt: string;
}

/** The business's one settings row, as the settings page reads and saves it (D4405). */
export interface SettingsStore {
  /**
   * The saved settings, or null when the business saved none.
   *
   * @throws {AssignmentSettingsInvalidError} when the stored row no longer parses.
   */
  find(scope: TenantScope): Promise<SavedSettings | null>;
  /** Saves the settings and keeps the in-turn pointer (m9); answers when it did. */
  save(scope: TenantScope, settings: AssignmentSettings): Promise<string>;
}
