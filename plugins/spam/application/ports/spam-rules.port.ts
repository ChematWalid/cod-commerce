import type { SpamRuleDraft, SpamRuleView, StoreId, TenantScope } from '@cod/shared';

/** A store's rules (D4600); every call names the scope's business and one of its stores only. */
export interface SpamRuleStore {
  /** The store's rules in evaluation order. */
  list(scope: TenantScope, storeId: StoreId): Promise<SpamRuleView[]>;
  insert(scope: TenantScope, storeId: StoreId, draft: SpamRuleDraft, position: number): Promise<SpamRuleView>;
  /** Replaces the rule's draft; null when the store holds no rule `id`. */
  update(scope: TenantScope, storeId: StoreId, id: string, draft: SpamRuleDraft): Promise<SpamRuleView | null>;
  /** Deletes the rule; false when the store holds no rule `id`. */
  delete(scope: TenantScope, storeId: StoreId, id: string): Promise<boolean>;
  /** Gives each rule of `ids` its index as position. */
  setPositions(scope: TenantScope, storeId: StoreId, ids: readonly string[]): Promise<void>;
}

/** Serialises the rule writers of one store until the transaction of `tx` ends (D4610 f). */
export interface SpamRulesLock {
  lockStore(tx: TenantScope, storeId: StoreId): Promise<void>;
}

/** Injection tokens of the ports above. */
export const SPAM_RULES: unique symbol = Symbol('SpamRuleStore');
export const SPAM_RULES_LOCK: unique symbol = Symbol('SpamRulesLock');
