import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import {
  type AssignmentRuleDraft,
  assignmentRuleDraftSchema,
  isSnowflake,
  type SavedAssignmentRule,
  type TenantScope,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AssignmentRuleEntity } from './assignment-rule.entity';

/**
 * The view of one stored row, checked again as a draft: a row the schema no longer accepts (a limit lowered since it
 * was saved, a source no order comes from) is shown off, without conditions or targets, never thrown, so it neither
 * stops the other rules nor hides the list from the merchant who must fix it.
 */
function viewOf(row: Omit<AssignmentRuleEntity, 'businessId' | 'storeId' | 'createdAt'>): SavedAssignmentRule {
  const { id, name, enabled, conditions, targetIds, position } = row;
  const updatedAt = row.updatedAt.toISOString();
  const draft = assignmentRuleDraftSchema.safeParse({ name, enabled, conditions, targetIds });
  if (draft.success) return { ...draft.data, id, position, updatedAt };
  return { id, name, enabled: false, conditions: {}, targetIds: [], position, updatedAt };
}

/**
 * The business's `assignment_rule` rows through `TenantRepository` (ADR 0002): every read and write names the scope's
 * business, so another business's rule id finds nothing; a non-snowflake id finds nothing either, instead of failing
 * the `bigint` cast. Create and reorder run under the business lock (D4406), which the caller takes.
 */
@Injectable()
export class AssignmentRuleRepository {
  private readonly rules: TenantRepository<AssignmentRuleEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rules = repositories.for(AssignmentRuleEntity);
  }

  /** The business's rules, first tried first. */
  async list(scope: TenantScope): Promise<SavedAssignmentRule[]> {
    const rows = await this.rules.find(scope, { order: { position: 'ASC', id: 'ASC' } });
    return rows.map(viewOf);
  }

  /** Adds a rule at `position`. */
  async insert(scope: TenantScope, draft: AssignmentRuleDraft, position: number): Promise<SavedAssignmentRule> {
    const now = new Date();
    const row = { ...draft, targetIds: [...draft.targetIds], id: this.ids.next(), position, createdAt: now };
    await this.rules.insert(scope, { ...row, storeId: null, updatedAt: now });
    return viewOf({ ...row, updatedAt: now });
  }

  /** Changes the parts of the rule `change` names; null when the business has no such rule. */
  async update(
    scope: TenantScope,
    id: string,
    { targetIds, ...change }: Partial<AssignmentRuleDraft>,
  ): Promise<SavedAssignmentRule | null> {
    if (!isSnowflake(id)) return null;
    const patch = { ...change, ...(targetIds && { targetIds: [...targetIds] }), updatedAt: new Date() };
    if ((await this.rules.update(scope, { id }, patch)) === 0) return null;
    const row = await this.rules.findOne(scope, { id });
    return row === null ? null : viewOf(row);
  }

  /** Deletes the rule; false when the business has no such rule. */
  async delete(scope: TenantScope, id: string): Promise<boolean> {
    if (!isSnowflake(id)) return false;
    return (await this.rules.delete(scope, { id })) === 1;
  }

  /** Gives each of `ids` its index as position, in the caller's transaction; another business's id changes nothing. */
  async renumber(scope: TenantScope, ids: readonly string[]): Promise<void> {
    for (const [position, id] of ids.entries()) {
      if (isSnowflake(id)) await this.rules.update(scope, { id }, { position });
    }
  }
}
