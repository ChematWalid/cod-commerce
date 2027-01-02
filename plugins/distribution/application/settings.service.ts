import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  type AssignmentSettings,
  DISTRIBUTION_DEFAULTS,
  type SavedAssignmentSettings,
  type TenantScope,
} from '@cod/shared';
import { DISTRIBUTION_ERROR_CODES as C } from '../domain/constants';
import { AssignmentSettingsInvalidError, DistributionRefusalError } from '../domain/errors';
import type { DistributionActivityLog } from '../domain/ports/distribution-activity.port';
import type { BusinessLock } from '../domain/ports/rule-store.port';
import type { SettingsStore } from '../domain/ports/settings-store.port';

/** What the settings page reads and writes through. */
export interface SettingsPorts {
  readonly settings: SettingsStore;
  readonly lock: BusinessLock;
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
  async get(scope: TenantScope): Promise<SavedAssignmentSettings> {
    const saved = await this.ports.settings.find(scope);
    return saved === null
      ? { ...DISTRIBUTION_DEFAULTS, updatedAt: null }
      : { ...saved.settings, updatedAt: saved.updatedAt };
  }

  /**
   * Replaces the settings and keeps the in-turn pointer (m9); a save that changes nothing writes nothing.
   *
   * @throws {DistributionRefusalError} when they were saved since `expectedUpdatedAt`, null for never or unreadable.
   */
  async put(
    scope: TenantScope,
    input: AssignmentSettings,
    expectedUpdatedAt: string | null,
  ): Promise<SavedAssignmentSettings> {
    await this.ports.lock.lockBusiness(scope);
    const previous = await this.previousOf(scope);
    const current = previous?.updatedAt ?? null;
    if (current !== expectedUpdatedAt) throw new DistributionRefusalError(C.OUTDATED);
    const changedFields = FIELDS.filter(
      (field) => previous === null || JSON.stringify(previous[field]) !== JSON.stringify(input[field]),
    );
    if (changedFields.length === 0) return { ...input, updatedAt: current };
    const updatedAt = await this.ports.settings.save(scope, input);
    await this.ports.activity.record(scope, {
      action: ACTIVITY_ACTIONS.ASSIGNMENT_SETTINGS_UPDATED,
      entityType: ACTIVITY_ENTITY_TYPES.ASSIGNMENT_SETTINGS,
      summary: 'Order distribution settings updated',
      diff: { changedFields },
    });
    return { ...input, updatedAt };
  }

  /** The settings a save replaces; null when the stored row no longer parses, which a save is the way to fix. */
  private async previousOf(scope: TenantScope): Promise<SavedAssignmentSettings | null> {
    try {
      return await this.get(scope);
    } catch (error: unknown) {
      if (error instanceof AssignmentSettingsInvalidError) return null;
      throw error;
    }
  }
}
