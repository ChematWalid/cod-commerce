import {
  listCharsOf,
  type SavedSpamRule,
  SPAM_RULE_LIMITS,
  type SpamRuleDraft,
  type StoreId,
  type TenantScope,
  touchesBuyerData,
} from '@cod/shared';
import {
  SpamRuleListsTooLargeError,
  SpamRuleNotFoundError,
  SpamRuleOrderError,
  SpamRuleOutdatedError,
  SpamRulesFullError,
} from '../domain/errors';
import { maskedRuleOf } from '../domain/rules/masked-rule';
import { requireStore } from '../domain/spam-reach';
import type { SpamCaller } from './held-orders.service';
import type { SpamTransactionPort } from './ports/spam-blocks.port';
import type { SpamRuleStore, SpamRulesLock } from './ports/spam-rules.port';

/** What the rules read and write through. */
export interface SpamRulesPorts {
  readonly rules: SpamRuleStore;
  readonly lock: SpamRulesLock;
  readonly transactions: SpamTransactionPort;
}

export interface SpamRuleRef {
  readonly storeId: string | undefined;
  readonly id: string;
}

export interface SpamRuleVersion extends SpamRuleRef {
  readonly expectedUpdatedAt: string;
}

/** The rules as `caller` may read them: buyer-data values masked without `orders.spam.view-phone` on the store. */
function readableBy(caller: SpamCaller, store: StoreId, rules: SavedSpamRule[]): SavedSpamRule[] {
  return caller.reach.viewPhone.includes(store) ? rules : rules.map(maskedRuleOf);
}

/**
 * The store a write acts on: `orders.spam.manage` there, plus `orders.spam.view-phone` for a draft on buyer data,
 * whose values a masked caller may neither read nor write (D4614). @throws SpamStoreRefusedError
 */
function writableStore(caller: SpamCaller, storeId: string | undefined, draft: SpamRuleDraft): StoreId {
  const store = requireStore(caller.reach.manage, storeId ?? caller.activeStoreId);
  if (touchesBuyerData(draft)) requireStore(caller.reach.viewPhone, store);
  return store;
}

/**
 * Refuses `draft` when it and the store's `others` would hold more list characters than `maxListCharsBusiness`.
 * @throws SpamRuleListsTooLargeError
 */
function requireListRoom(others: readonly SavedSpamRule[], draft: SpamRuleDraft): void {
  const chars = others.reduce((sum, rule) => sum + listCharsOf(rule), listCharsOf(draft));
  if (chars > SPAM_RULE_LIMITS.maxListCharsBusiness) throw new SpamRuleListsTooLargeError();
}

/**
 * A store's spam rules (D4600): reading needs `orders.spam.view` on the store, writing `orders.spam.manage` on it; the
 * request's active store when none is named. Without `orders.spam.view-phone` lists mask buyer-data values and writes on them are refused (D4614).
 * Drafts arrive parsed by `ruleDraftSchema` (D4601). Every write runs under the store's lock, so two writers never pass the rule or list-character caps together or interleave positions
 * (D4610 f, D4615).
 */
export class SpamRulesService {
  constructor(private readonly ports: SpamRulesPorts) {}

  /** The store's rules in evaluation order. @throws SpamStoreRefusedError */
  async list(caller: SpamCaller, storeId: string | undefined): Promise<SavedSpamRule[]> {
    const store = requireStore(caller.reach.view, storeId ?? caller.activeStoreId);
    return readableBy(caller, store, await this.ports.rules.list(caller.scope, store));
  }

  /**
   * Adds a rule after the store's last one.
   * @throws SpamStoreRefusedError, SpamRulesFullError, SpamRuleListsTooLargeError
   */
  async create(caller: SpamCaller, storeId: string | undefined, draft: SpamRuleDraft): Promise<SavedSpamRule> {
    const store = writableStore(caller, storeId, draft);
    return this.ports.transactions.run(caller.scope, async (tx) => {
      await this.ports.lock.lockStore(tx, store);
      const rules = await this.ports.rules.list(tx, store);
      if (rules.length >= SPAM_RULE_LIMITS.maxRules) throw new SpamRulesFullError();
      requireListRoom(rules, draft);
      const position = (rules.at(-1)?.position ?? -1) + 1;
      return this.ports.rules.insert(tx, store, draft, position);
    });
  }

  /**
   * Replaces rule `id`'s draft, read at `expectedUpdatedAt`.
   * @throws SpamStoreRefusedError, SpamRuleNotFoundError, SpamRuleOutdatedError, SpamRuleListsTooLargeError
   */
  async update(
    caller: SpamCaller,
    { storeId, id, expectedUpdatedAt }: SpamRuleVersion,
    draft: SpamRuleDraft,
  ): Promise<SavedSpamRule> {
    const store = writableStore(caller, storeId, draft);
    return this.ports.transactions.run(caller.scope, async (tx) => {
      const { rule, others } = await this.lockedRule(tx, store, id);
      if (rule.updatedAt !== expectedUpdatedAt) throw new SpamRuleOutdatedError();
      requireListRoom(others, draft);
      return this.change(tx, store, id, draft);
    });
  }

  /**
   * Turns rule `id` on or off and leaves the rest of it as it is now. @throws SpamStoreRefusedError,
   * SpamRuleNotFoundError, also for a rule that no longer reads
   */
  async setEnabled(caller: SpamCaller, { storeId, id }: SpamRuleRef, enabled: boolean): Promise<SavedSpamRule> {
    const store = requireStore(caller.reach.manage, storeId ?? caller.activeStoreId);
    return this.ports.transactions.run(caller.scope, async (tx) => {
      const { rule } = await this.lockedRule(tx, store, id);
      if (rule.invalid === true) throw new SpamRuleNotFoundError();
      writableStore(caller, storeId, rule);
      return this.change(tx, store, id, { enabled });
    });
  }

  private async lockedRule(tx: TenantScope, store: StoreId, id: string) {
    await this.ports.lock.lockStore(tx, store);
    const rules = await this.ports.rules.list(tx, store);
    const rule = rules.find((candidate) => candidate.id === id);
    if (rule === undefined) throw new SpamRuleNotFoundError();
    return { rule, others: rules.filter((candidate) => candidate.id !== id) };
  }

  private async change(
    tx: TenantScope,
    store: StoreId,
    id: string,
    change: Partial<SpamRuleDraft>,
  ): Promise<SavedSpamRule> {
    const changed = await this.ports.rules.update(tx, store, id, change);
    if (changed === null) throw new SpamRuleNotFoundError();
    return changed;
  }

  /** Deletes rule `id`; the others keep their order. @throws SpamStoreRefusedError, SpamRuleNotFoundError */
  async remove(caller: SpamCaller, storeId: string | undefined, id: string): Promise<void> {
    const store = requireStore(caller.reach.manage, storeId ?? caller.activeStoreId);
    if (!(await this.ports.rules.delete(caller.scope, store, id))) throw new SpamRuleNotFoundError();
  }

  /**
   * Gives the store's rules the order of `ids`, which must name each of them once.
   * @throws SpamStoreRefusedError, SpamRuleNotFoundError for an id the store does not hold, SpamRuleOrderError
   */
  async reorder(caller: SpamCaller, storeId: string | undefined, ids: readonly string[]): Promise<SavedSpamRule[]> {
    const store = requireStore(caller.reach.manage, storeId ?? caller.activeStoreId);
    return this.ports.transactions.run(caller.scope, async (tx) => {
      await this.ports.lock.lockStore(tx, store);
      const held = new Set((await this.ports.rules.list(tx, store)).map((rule) => rule.id));
      if (ids.some((id) => !held.has(id))) throw new SpamRuleNotFoundError();
      if (ids.length !== held.size || new Set(ids).size !== ids.length) throw new SpamRuleOrderError();
      await this.ports.rules.setPositions(tx, store, ids);
      return readableBy(caller, store, await this.ports.rules.list(tx, store));
    });
  }
}
