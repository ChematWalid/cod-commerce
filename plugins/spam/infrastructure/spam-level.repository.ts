import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { SpamLevel, StoreId, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { SpamLevelPort } from '../application/ports/spam-level.port';
import { SpamSettingsEntity } from './spam-settings.entity';

/** {@link SpamLevelPort} over `spam_settings` through `TenantRepository` (ADR 0002): one store of one business. */
@Injectable()
export class TypeOrmSpamLevel implements SpamLevelPort {
  private readonly settings: TenantRepository<SpamSettingsEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.settings = repositories.for(SpamSettingsEntity);
  }

  async levelOf(scope: TenantScope, storeId: StoreId): Promise<SpamLevel | null> {
    const row = await this.settings.findOne(scope, { storeId });
    return row?.level ?? null;
  }
}
