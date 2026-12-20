import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  type AssignmentSettings,
  DISTRIBUTION_DEFAULTS,
  type TenantScope,
} from '@cod/shared';
import { AssignmentSettingsInvalidError } from '../domain/errors';
import type { DistributionActivityLog } from '../domain/ports/distribution-activity.port';
import type { SettingsStore } from '../domain/ports/settings-store.port';

/** What the settings page reads and writes through. */
export interface SettingsPorts {
  readonly settings: SettingsStore;
  readonly activity: DistributionActivityLog;
}

const FIELDS = ['mode', 'reclaimMinutes', 'maxHops', 'workingHours'] as const;

/** The business's assignment settings (D4405): one row per business, the defaults before the first save. */
export class SettingsService {
  constructor(private readonly ports: SettingsPorts) {}

  /**
   * The saved settings, or the defaults when the business saved none.
   *
   * @throws {AssignmentSettingsInvalidError} when the stored row no longer parses.
   */
  async get(scope: TenantScope): Promise<AssignmentSettings> {
    return (await this.ports.settings.find(scope))?.settings ?? DISTRIBUTION_DEFAULTS;
  }

  /** Replaces the settings and keeps the in-turn pointer (m9); a save that changes nothing writes nothing. */
  async put(scope: TenantScope, input: AssignmentSettings): Promise<AssignmentSettings> {
    const previous = await this.previousOf(scope);
    // Both sides come out of the same strict schema, so their keys share one order and JSON compares them.
    const changedFields = FIELDS.filter(
      (field) => previous === null || JSON.stringify(previous[field]) !== JSON.stringify(input[field]),
    );
    if (changedFields.length === 0) return input;
    await this.ports.settings.save(scope, input);
    await this.ports.activity.record(scope, {
      action: ACTIVITY_ACTIONS.ASSIGNMENT_SETTINGS_UPDATED,
      entityType: ACTIVITY_ENTITY_TYPES.ASSIGNMENT_SETTINGS,
      summary: 'Order distribution settings updated',
      diff: { changedFields },
    });
    return input;
  }

  /** The settings a save replaces; null when the stored row no longer parses, which a save is the way to fix. */
  private async previousOf(scope: TenantScope): Promise<AssignmentSettings | null> {
    try {
      return await this.get(scope);
    } catch (error: unknown) {
      if (error instanceof AssignmentSettingsInvalidError) return null;
      throw error;
    }
  }
}
