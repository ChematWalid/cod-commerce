import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  CUSTOM_STATUS_ACTIVITY_FIELDS,
  type CustomStatusActivityDiff,
  type CustomStatusCreate,
  type CustomStatusPatch as CustomStatusPatchInput,
  type TenantScope,
  toSnowflake,
} from '@cod/shared';
import { changedFieldsOf, pickFields } from '../domain/changed-fields';
import { CustomStatusUnknownError } from '../domain/errors';
import type { CustomStatusRow, CustomStatusStore } from '../domain/ports/custom-status-store.port';
import type { SettingsActivityPort } from '../domain/ports/settings-activity.port';

/** What the custom statuses read and write through. */
export interface CustomStatusesPorts {
  readonly statuses: CustomStatusStore;
  readonly activity: SettingsActivityPort;
}

/**
 * A business's custom order statuses and Tracking labels (ADR 0009 §5): data on a base state, never process states.
 * Both kinds are stored and listed whatever `useLabelStatuses` says; the dashboard decides what to show. Every write
 * records one activity row in the caller's transaction (D4113).
 */
export class CustomStatusesService {
  constructor(private readonly ports: CustomStatusesPorts) {}

  /** Every custom status of the business, both kinds, oldest first. */
  list(scope: TenantScope): Promise<readonly CustomStatusRow[]> {
    return this.ports.statuses.list(scope);
  }

  /** Adds a status on no base state. @throws {NameTakenError} for a name the business uses for that kind. */
  async create(scope: TenantScope, input: CustomStatusCreate): Promise<CustomStatusRow> {
    const status = { ...input, baseState: null };
    const id = await this.ports.statuses.insert(scope, status);
    await this.record(scope, 'created', {
      customStatusId: toSnowflake(id),
      name: input.name,
      changedFields: [...CUSTOM_STATUS_ACTIVITY_FIELDS],
    });
    return { ...status, id };
  }

  /**
   * Changes the fields `patch` sets; a patch that changes nothing writes nothing.
   *
   * @throws {CustomStatusUnknownError} for no such status of the business.
   * @throws {NameTakenError} for a name the business uses for that kind.
   */
  async update(scope: TenantScope, id: string, patch: CustomStatusPatchInput): Promise<CustomStatusRow> {
    const current = await this.ports.statuses.find(scope, id);
    if (current === null) throw new CustomStatusUnknownError();
    const changedFields = changedFieldsOf(current, patch, CUSTOM_STATUS_ACTIVITY_FIELDS);
    if (changedFields.length === 0) return current;
    const changes = pickFields(patch, changedFields);
    await this.ports.statuses.update(scope, id, changes);
    const updated = { ...current, ...changes };
    await this.record(scope, 'updated', { customStatusId: toSnowflake(id), name: updated.name, changedFields });
    return updated;
  }

  private record(scope: TenantScope, move: 'created' | 'updated', diff: CustomStatusActivityDiff): Promise<void> {
    const created = move === 'created';
    return this.ports.activity.record(scope, {
      action: created ? ACTIVITY_ACTIONS.CUSTOM_STATUS_CREATED : ACTIVITY_ACTIONS.CUSTOM_STATUS_UPDATED,
      summary: created ? 'Custom status created' : 'Custom status updated',
      entityType: ACTIVITY_ENTITY_TYPES.CUSTOM_STATUS,
      diff,
    });
  }
}
