import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import {
  isSnowflake,
  type SpamRuleDraft,
  spamRuleConditionsSchema,
  type SpamRuleView,
  type StoreId,
  type TenantScope,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { SpamRuleStore } from '../application/ports/spam-rules.port';
import { SpamRuleEntity } from './spam-rule.entity';

const viewOf = ({ id, name, enabled, action, conditions, position }: SpamRuleEntity): SpamRuleView => ({
  id,
  name,
  enabled,
  action,
  conditions: spamRuleConditionsSchema.parse(conditions),
  position,
});

/**
 * {@link SpamRuleStore} over `spam_rule` through `TenantRepository` (ADR 0002): every read and write names the scope's
 * business and the store, so another store's or business's rule id finds nothing. A non-snowflake id finds nothing
 * either, instead of failing the `bigint` cast.
 */
@Injectable()
export class TypeOrmSpamRules implements SpamRuleStore {
  private readonly rules: TenantRepository<SpamRuleEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rules = repositories.for(SpamRuleEntity);
  }

  async list(scope: TenantScope, storeId: StoreId): Promise<SpamRuleView[]> {
    const rows = await this.rules.find(scope, { where: { storeId }, order: { position: 'ASC', id: 'ASC' } });
    return rows.map(viewOf);
  }

  async insert(scope: TenantScope, storeId: StoreId, draft: SpamRuleDraft, position: number): Promise<SpamRuleView> {
    const now = new Date();
    const row = { ...draft, id: this.ids.next(), storeId, position, createdAt: now, updatedAt: now };
    await this.rules.insert(scope, row);
    return viewOf({ ...row, businessId: scope.businessId });
  }

  async update(scope: TenantScope, storeId: StoreId, id: string, draft: SpamRuleDraft): Promise<SpamRuleView | null> {
    if (!isSnowflake(id)) return null;
    if ((await this.rules.update(scope, { storeId, id }, { ...draft, updatedAt: new Date() })) === 0) return null;
    const row = await this.rules.findOne(scope, { storeId, id });
    return row === null ? null : viewOf(row);
  }

  async delete(scope: TenantScope, storeId: StoreId, id: string): Promise<boolean> {
    if (!isSnowflake(id)) return false;
    return (await this.rules.delete(scope, { storeId, id })) === 1;
  }

  async setPositions(scope: TenantScope, storeId: StoreId, ids: readonly string[]): Promise<void> {
    for (const [position, id] of ids.entries()) await this.rules.update(scope, { storeId, id }, { position });
  }
}
