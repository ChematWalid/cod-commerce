import type { SavedSpamRule, SpamRuleDraft, SpamRuleView, StoreId, TenantScope } from '@cod/shared';

/** A store's rules (D4600); every call names the scope's business and one of its stores only. */
export interface SpamRuleStore {
  /** The store's rules in evaluation order. */
  list(scope: TenantScope, storeId: StoreId): Promise<SavedSpamRule[]>;
  /** A fingerprint of the store's rules that changes whenever one is added, changed, moved or deleted (D4615). */
  stamp(scope: TenantScope, storeId: StoreId): Promise<string>;
  insert(scope: TenantScope, storeId: StoreId, draft: SpamRuleDraft, position: number): Promise<SavedSpamRule>;
  /** Changes the parts of the rule `change` names; null when the store holds no rule `id`. */
  update(
    scope: TenantScope,
    storeId: StoreId,
    id: string,
    change: Partial<SpamRuleDraft>,
  ): Promise<SavedSpamRule | null>;
  /** Deletes the rule; false when the store holds no rule `id`. */
  delete(scope: TenantScope, storeId: StoreId, id: string): Promise<boolean>;
  /** Gives each rule of `ids` its index as position. */
  setPositions(scope: TenantScope, storeId: StoreId, ids: readonly string[]): Promise<void>;
}

/** Serialises the rule writers of one store until the transaction of `tx` ends (D4610 f). */
export interface SpamRulesLock {
  lockStore(tx: TenantScope, storeId: StoreId): Promise<void>;
}

/** The rules a gated submit is weighed with (D4603). */
export interface SpamRulesPort {
  /**
   * The store's valid rules in evaluation order, checked once per change of the store's rule stamp, not per submit
   * (D4615); `null` when they cannot be read (already logged), so the submit is weighed without them (fail open).
   */
  rulesOf(scope: TenantScope, storeId: StoreId): Promise<readonly SpamRuleView[] | null>;
}

/** Injection tokens of the ports above. */
export const SPAM_RULES: unique symbol = Symbol('SpamRuleStore');
export const SPAM_RULES_LOCK: unique symbol = Symbol('SpamRulesLock');
export const SPAM_GATE_RULES: unique symbol = Symbol('SpamRulesPort');
