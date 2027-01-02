import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import {
  isSnowflake,
  ruleDraftSchema,
  type SavedSpamRule,
  SPAM_RULE_ACTIONS,
  type SpamRuleDraft,
  type StoreId,
  type TenantScope,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { SpamRuleStore } from '../application/ports/spam-rules.port';
import { withoutDeadPrefixes } from '../domain/rules/predicates';
import { SpamRuleEntity } from './spam-rule.entity';

/**
 * The view of one stored row, checked again as a draft: a row the schema no longer accepts (unknown action, a field
 * or value refused since it was saved) is marked `invalid`, off and without conditions, never thrown, so one bad row
 * neither stops the other rules at the gate nor hides the list from the merchant who must delete it.
 */
function viewOf({ id, name, enabled, action, conditions, position, ...row }: SpamRuleEntity): SavedSpamRule {
  const updatedAt = row.updatedAt.toISOString();
  const live = Array.isArray(conditions) ? conditions.map(withoutDeadPrefixes) : conditions;
  const draft = ruleDraftSchema.safeParse({ name, enabled, action, conditions: live });
  if (draft.success) return { ...draft.data, id, position, updatedAt };
  const shownAction = SPAM_RULE_ACTIONS.includes(action) ? action : 'flag';
  return { id, name, enabled: false, action: shownAction, conditions: [], position, updatedAt, invalid: true };
}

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

  async list(scope: TenantScope, storeId: StoreId): Promise<SavedSpamRule[]> {
    const rows = await this.rules.find(scope, { where: { storeId }, order: { position: 'ASC', id: 'ASC' } });
    return rows.map(viewOf);
  }

  /** Each rule's id, place and last write; exact, so a reorder or an update in the same millisecond still shows. */
  async stamp(scope: TenantScope, storeId: StoreId): Promise<string> {
    const rows = await this.rules.find(scope, {
      select: { id: true, position: true, updatedAt: true },
      where: { storeId },
      order: { position: 'ASC', id: 'ASC' },
    });
    return rows.map(({ id, position, updatedAt }) => `${id}:${String(position)}:${updatedAt.toISOString()}`).join(',');
  }

  async insert(scope: TenantScope, storeId: StoreId, draft: SpamRuleDraft, position: number): Promise<SavedSpamRule> {
    const now = new Date();
    const row = { ...draft, id: this.ids.next(), storeId, position, createdAt: now, updatedAt: now };
    await this.rules.insert(scope, row);
    return viewOf({ ...row, businessId: scope.businessId });
  }

  async update(
    scope: TenantScope,
    storeId: StoreId,
    id: string,
    change: Partial<SpamRuleDraft>,
  ): Promise<SavedSpamRule | null> {
    if (!isSnowflake(id)) return null;
    if ((await this.rules.update(scope, { storeId, id }, { ...change, updatedAt: new Date() })) === 0) return null;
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
