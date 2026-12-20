import {
  listCharsOf,
  SPAM_RULE_LIMITS,
  type SpamRuleDraft,
  type SpamRuleView,
  type StoreId,
  touchesBuyerData,
} from '@cod/shared';
import {
  SpamRuleListsTooLargeError,
  SpamRuleNotFoundError,
  SpamRuleOrderError,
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

/** The rules as `caller` may read them: buyer-data values masked without `orders.spam.view-phone` on the store. */
function readableBy(caller: SpamCaller, store: StoreId, rules: SpamRuleView[]): SpamRuleView[] {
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
function requireListRoom(others: readonly SpamRuleView[], draft: SpamRuleDraft): void {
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
  async list(caller: SpamCaller, storeId: string | undefined): Promise<SpamRuleView[]> {
    const store = requireStore(caller.reach.view, storeId ?? caller.activeStoreId);
    return readableBy(caller, store, await this.ports.rules.list(caller.scope, store));
  }

  /**
   * Adds a rule after the store's last one.
   * @throws SpamStoreRefusedError, SpamRulesFullError, SpamRuleListsTooLargeError
   */
  async create(caller: SpamCaller, storeId: string | undefined, draft: SpamRuleDraft): Promise<SpamRuleView> {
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

  /** Replaces rule `id`'s draft. @throws SpamStoreRefusedError, SpamRuleNotFoundError, SpamRuleListsTooLargeError */
  async update(
    caller: SpamCaller,
    storeId: string | undefined,
    id: string,
    draft: SpamRuleDraft,
  ): Promise<SpamRuleView> {
    const store = writableStore(caller, storeId, draft);
    return this.ports.transactions.run(caller.scope, async (tx) => {
      await this.ports.lock.lockStore(tx, store);
      const rules = await this.ports.rules.list(tx, store);
      if (!rules.some((rule) => rule.id === id)) throw new SpamRuleNotFoundError();
      const others = rules.filter((rule) => rule.id !== id);
      requireListRoom(others, draft);
      const updated = await this.ports.rules.update(tx, store, id, draft);
      if (updated === null) throw new SpamRuleNotFoundError();
      return updated;
    });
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
  async reorder(caller: SpamCaller, storeId: string | undefined, ids: readonly string[]): Promise<SpamRuleView[]> {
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
