import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DEFAULT_ORDER_SETTINGS } from '../domain/constants';
import type { OrderSettingsRow, OrderSettingsStore } from '../domain/ports/order-settings-store.port';
import { OrderSettingsEntity } from './order-settings.entity';

/** {@link OrderSettingsStore} on `TenantRepository` (ADR 0002): the business's one row, made on its first save. */
@Injectable()
export class TypeOrmOrderSettingsStore implements OrderSettingsStore {
  private readonly settings: TenantRepository<OrderSettingsEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.settings = repositories.for(OrderSettingsEntity);
  }

  async get(scope: TenantScope): Promise<OrderSettingsRow> {
    const row = await this.settings.findOne(scope, {});
    if (row === null) return DEFAULT_ORDER_SETTINGS;
    const { requireCancelReason, useLabelStatuses, suggestedSeededAt } = row;
    return { requireCancelReason, useLabelStatuses, suggestedSeededAt };
  }

  /**
   * shortcut: two first saves of one business racing both insert and one fails on the unique index, retry on the
   * client; upgrade to an `ON CONFLICT` upsert if settings ever get written without a person behind them.
   */
  async save(scope: TenantScope, patch: Partial<OrderSettingsRow>): Promise<void> {
    if ((await this.settings.update(scope, {}, patch)) > 0) return;
    await this.settings.insert(scope, { ...DEFAULT_ORDER_SETTINGS, ...patch, id: this.ids.next(), storeId: null });
  }
}
