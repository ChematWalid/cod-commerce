import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  ORDER_SETTINGS_ACTIVITY_FIELDS,
  type OrderSettings,
  type TenantScope,
} from '@cod/shared';
import { changedFieldsOf } from '../domain/changed-fields';
import type { OrderSettingsStore } from '../domain/ports/order-settings-store.port';
import type { SettingsActivityPort } from '../domain/ports/settings-activity.port';

/** What the order settings read and write through. */
export interface OrderSettingsPorts {
  readonly settings: OrderSettingsStore;
  readonly activity: SettingsActivityPort;
}

/** A business's order settings ("require a cancel reason", "use label statuses"), one row per business. */
export class OrderSettingsService {
  constructor(private readonly ports: OrderSettingsPorts) {}

  /** The saved settings, or the defaults before the first save. */
  async get(scope: TenantScope): Promise<OrderSettings> {
    const { requireCancelReason, useLabelStatuses } = await this.ports.settings.get(scope);
    return { requireCancelReason, useLabelStatuses };
  }

  /**
   * Replaces the settings; a save that changes nothing writes nothing.
   *
   * @throws {OrderSettingsConflictError} when a concurrent first save of the business won.
   */
  async put(scope: TenantScope, input: OrderSettings): Promise<OrderSettings> {
    const changedFields = changedFieldsOf(await this.get(scope), input, ORDER_SETTINGS_ACTIVITY_FIELDS);
    if (changedFields.length === 0) return input;
    await this.ports.settings.save(scope, input);
    await this.ports.activity.record(scope, {
      action: ACTIVITY_ACTIONS.ORDER_SETTINGS_UPDATED,
      summary: 'Order settings updated',
      entityType: ACTIVITY_ENTITY_TYPES.ORDER_SETTINGS,
      diff: { changedFields },
    });
    return input;
  }
}
