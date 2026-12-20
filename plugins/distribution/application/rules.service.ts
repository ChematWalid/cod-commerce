import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  type AssignmentRuleDraft,
  type AssignmentRuleView,
  DISTRIBUTION_LIMITS,
  type TenantScope,
} from '@cod/shared';
import { DISTRIBUTION_ERROR_CODES as C } from '../domain/constants';
import { DistributionRefusalError } from '../domain/errors';
import type { AssignableMembers } from '../domain/ports/assignable-members.port';
import type { DistributionActivityLog } from '../domain/ports/distribution-activity.port';
import type { BusinessLock, RuleStore } from '../domain/ports/rule-store.port';

/** What the rules page reads and writes through; every write runs in the caller's transaction. */
export interface RulesPorts {
  readonly rules: RuleStore;
  readonly lock: BusinessLock;
  readonly members: AssignableMembers;
  readonly activity: DistributionActivityLog;
}

type RuleAction =
  | typeof ACTIVITY_ACTIONS.ASSIGNMENT_RULE_CREATED
  | typeof ACTIVITY_ACTIONS.ASSIGNMENT_RULE_UPDATED
  | typeof ACTIVITY_ACTIONS.ASSIGNMENT_RULE_DELETED;

const SUMMARIES: Readonly<Record<RuleAction, string>> = {
  [ACTIVITY_ACTIONS.ASSIGNMENT_RULE_CREATED]: 'Distribution rule created',
  [ACTIVITY_ACTIONS.ASSIGNMENT_RULE_UPDATED]: 'Distribution rule updated',
  [ACTIVITY_ACTIONS.ASSIGNMENT_RULE_DELETED]: 'Distribution rule deleted',
};

/**
 * The business's ordered exception rules (D4406). Create, delete and reorder take the business lock (D4410), so the
 * cap and the positions 0..n-1 hold against concurrent writes and picks.
 */
export class RulesService {
  constructor(private readonly ports: RulesPorts) {}

  /** The rules, first tried first. */
  list(scope: TenantScope): Promise<readonly AssignmentRuleView[]> {
    return this.ports.rules.list(scope);
  }

  /**
   * Adds a rule last. `storeIds` are the stores the caller's business holds.
   *
   * @throws {DistributionRefusalError} for an unknown store or target, or when the business has the most rules.
   */
  async create(
    scope: TenantScope,
    draft: AssignmentRuleDraft,
    storeIds: readonly string[],
  ): Promise<AssignmentRuleView> {
    await this.checkReferences(scope, draft, storeIds);
    await this.ports.lock.lockBusiness(scope);
    const existing = await this.ports.rules.list(scope);
    if (existing.length >= DISTRIBUTION_LIMITS.rules) throw new DistributionRefusalError(C.RULE_LIMIT);
    const view = await this.ports.rules.insert(scope, draft, existing.length);
    await this.record(scope, ACTIVITY_ACTIONS.ASSIGNMENT_RULE_CREATED, view);
    return view;
  }

  /**
   * Replaces a rule's draft, keeping its place.
   *
   * @throws {DistributionRefusalError} for a rule the business does not have (checked first), an unknown store or
   * target.
   */
  async update(
    scope: TenantScope,
    id: string,
    draft: AssignmentRuleDraft,
    storeIds: readonly string[],
  ): Promise<AssignmentRuleView> {
    await this.existing(scope, id);
    await this.checkReferences(scope, draft, storeIds);
    const view = await this.ports.rules.update(scope, id, draft);
    if (view === null) throw new DistributionRefusalError(C.RULE_NOT_FOUND);
    await this.record(scope, ACTIVITY_ACTIONS.ASSIGNMENT_RULE_UPDATED, view);
    return view;
  }

  /**
   * Deletes a rule and closes the gap it leaves in the positions.
   *
   * @throws {DistributionRefusalError} for a rule the business does not have.
   */
  async delete(scope: TenantScope, id: string): Promise<void> {
    await this.ports.lock.lockBusiness(scope);
    const [rule, rules] = await this.existing(scope, id);
    if (!(await this.ports.rules.delete(scope, id))) throw new DistributionRefusalError(C.RULE_NOT_FOUND);
    await this.ports.rules.renumber(
      scope,
      rules.filter((other) => other.id !== id).map((other) => other.id),
    );
    await this.record(scope, ACTIVITY_ACTIONS.ASSIGNMENT_RULE_DELETED, rule);
  }

  /**
   * Puts the rules in the order of `ids`, which must be exactly the business's rule ids.
   *
   * @throws {DistributionRefusalError} when `ids` miss a rule or name one the business does not have.
   */
  async reorder(scope: TenantScope, ids: readonly string[]): Promise<readonly AssignmentRuleView[]> {
    await this.ports.lock.lockBusiness(scope);
    const known = new Set((await this.ports.rules.list(scope)).map((rule) => rule.id));
    if (ids.length !== known.size || !ids.every((id) => known.has(id))) {
      throw new DistributionRefusalError(C.RULE_ORDER_MISMATCH);
    }
    await this.ports.rules.renumber(scope, ids);
    await this.ports.activity.record(scope, {
      action: ACTIVITY_ACTIONS.ASSIGNMENT_RULE_REORDERED,
      entityType: ACTIVITY_ENTITY_TYPES.ASSIGNMENT_RULE,
      entityId: scope.businessId,
      summary: 'Distribution rules reordered',
      diff: { ruleIds: ids },
    });
    return this.ports.rules.list(scope);
  }

  /** The rule `id` and every rule of the business; another business's id is not found (ADR 0002). */
  private async existing(scope: TenantScope, id: string): Promise<[AssignmentRuleView, readonly AssignmentRuleView[]]> {
    const rules = await this.ports.rules.list(scope);
    const rule = rules.find((candidate) => candidate.id === id);
    if (rule === undefined) throw new DistributionRefusalError(C.RULE_NOT_FOUND);
    return [rule, rules];
  }

  /** A rule names only the business's stores and its active members with an administrator (D4408). */
  private async checkReferences(
    scope: TenantScope,
    { conditions, targetIds }: AssignmentRuleDraft,
    storeIds: readonly string[],
  ): Promise<void> {
    if (conditions.storeIds?.some((id) => !storeIds.includes(id)) === true) {
      throw new DistributionRefusalError(C.STORE_UNKNOWN);
    }
    const members = await this.ports.members.list(scope);
    const active = new Set(members.filter((member) => member.active).map((member) => member.administratorId));
    if (targetIds.some((id) => !active.has(id))) throw new DistributionRefusalError(C.TARGET_UNKNOWN);
  }

  private record(scope: TenantScope, action: RuleAction, { id, name }: AssignmentRuleView): Promise<void> {
    return this.ports.activity.record(scope, {
      action,
      entityType: ACTIVITY_ENTITY_TYPES.ASSIGNMENT_RULE,
      entityId: id,
      summary: SUMMARIES[action],
      diff: { name },
    });
  }
}
