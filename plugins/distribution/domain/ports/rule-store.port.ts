import type { AssignmentRuleDraft, SavedAssignmentRule, TenantScope } from '@cod/shared';

/** The business's exception rules (D4406); another business's rule id finds nothing. */
export interface RuleStore {
  /** The rules, first tried first. */
  list(scope: TenantScope): Promise<readonly SavedAssignmentRule[]>;
  insert(scope: TenantScope, draft: AssignmentRuleDraft, position: number): Promise<SavedAssignmentRule>;
  /** Null when the business has no such rule. */
  update(scope: TenantScope, id: string, change: Partial<AssignmentRuleDraft>): Promise<SavedAssignmentRule | null>;
  /** False when the business has no such rule. */
  delete(scope: TenantScope, id: string): Promise<boolean>;
  /** Gives each of `ids` its index as position, in the caller's transaction. */
  renumber(scope: TenantScope, ids: readonly string[]): Promise<void>;
}

/** Serialises a business's rule creates, deletes and reorders with its picks (D4410), until the transaction ends. */
export interface BusinessLock {
  lockBusiness(scope: TenantScope): Promise<void>;
}
