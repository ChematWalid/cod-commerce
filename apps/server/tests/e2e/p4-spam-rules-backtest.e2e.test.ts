import { SPAM_RULE_HINTS, SPAM_RULE_LIMITS, type SpamRuleBacktestView, type SpamRuleDraft } from '@cod/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Caller } from '../isolation/http';
import { acceptedOf, type IntakeBusiness } from '../isolation/intake-world';
import { restAs, type SpamBusiness, spamSuite, storeLimitedMember, submitFrom } from '../isolation/spam-world';
import { E2E_PORTS } from './support/ports';

const BOOT_TIMEOUT_MS = 300_000;
const { thinOrders, minMatchedForShare } = SPAM_RULE_LIMITS.quality;
const BIG: SpamRuleDraft = {
  name: 'Big orders',
  enabled: true,
  action: 'spam',
  conditions: [{ field: 'quantity', op: 'gte', value: 5 }],
};
/** A draft on buyer data: every synthetic number below starts this way. */
const BY_PHONE: SpamRuleDraft = { ...BIG, conditions: [{ field: 'phone', op: 'starts_with', value: ['0555000'] }] };
const KEPT = 24;
const LOST = 3;
/** Synthetic mobiles, one per submit, so no duplicate or phone velocity holds an order. */
let phoneSeq = 0;
const nextPhone = (): string => `05550005${String((phoneSeq += 1)).padStart(2, '0')}`;

/**
 * P4.S6 rule quality hints (Task 5, D4606, D4614): `POST /spam/rules/backtest` replays a draft over the named store's
 * recent orders. Another store's or business's orders never count, a caller without `orders.spam.manage` on the store
 * is refused, and so is a draft on buyer data without `orders.spam.view-phone`; a few matches are never counted, and
 * the draft is validated like a saved one.
 */
describe('P4 spam rule backtest', () => {
  const spam = spamSuite('p4-spam-rules-backtest', E2E_PORTS.p4SpamRulesBacktest);
  let a: SpamBusiness;
  let b: SpamBusiness;
  let viewer: Caller;
  let manager: Caller;

  const backtest = (caller: Caller, store: IntakeBusiness, draft: unknown, query = '') =>
    restAs(spam, caller, store, { method: 'POST', path: `/spam/rules/backtest${query}`, body: draft });
  /** Places `count` big orders in `store`; their buyers' E.164 numbers. */
  const place = async (store: IntakeBusiness, count: number): Promise<string[]> => {
    const phones: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const phone = nextPhone();
      const { track } = acceptedOf(await submitFrom(spam, store, { phone, quantity: 6 }));
      if (track === null) throw new Error('the order was held, not placed');
      phones.push(`+213${phone.slice(1)}`);
    }
    return phones;
  };
  const setStatus = (phones: readonly string[], status: string): Promise<unknown> =>
    spam.sql('UPDATE cod_order SET status = $2 WHERE "phoneE164" = ANY($1::text[])', [phones, status]);

  beforeAll(async () => {
    ({ a, b } = await spam.init());
    viewer = await storeLimitedMember(spam, a, a.stores[0], ['orders.spam.view']);
    manager = await storeLimitedMember(spam, a, a.stores[0], ['orders.spam.view', 'orders.spam.manage']);
    const phones = await place(a.stores[0], thinOrders);
    await setStatus(phones.slice(0, KEPT), 'Confirmed');
    await setStatus(phones.slice(KEPT, KEPT + LOST), 'Cancelled');
    await place(a.stores[1], 2);
    await place(b.stores[0], 1);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await spam.destroy();
  });

  it("replays the draft over the store's orders and says it is broad and would have held kept orders", async () => {
    // Act
    const answer = await backtest(manager, a.stores[0], BIG);

    // Assert
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({
      sampleSize: thinOrders,
      matched: thinOrders,
      decided: KEPT + LOST,
      keptShare: KEPT / (KEPT + LOST),
      skippedConditions: [],
      hints: [
        { code: SPAM_RULE_HINTS.TOO_BROAD, params: { percent: 100 } },
        { code: SPAM_RULE_HINTS.MOSTLY_KEPT, params: { percent: 89, decided: KEPT + LOST } },
      ],
    } satisfies SpamRuleBacktestView);
  });

  it("lists the conditions it could not replay and judges by the others, on another store's own orders only", async () => {
    // Arrange
    const draft: SpamRuleDraft = {
      ...BIG,
      conditions: [{ field: 'device_orders', op: 'gte', value: { count: 3, window: '1h' } }, ...BIG.conditions],
    };

    // Act
    const answer = await backtest(a.owner, a.stores[1], draft);

    // Assert
    expect(answer.body).toEqual({
      sampleSize: 2,
      matched: null,
      decided: null,
      keptShare: null,
      skippedConditions: [0],
      hints: [
        { code: SPAM_RULE_HINTS.PARTIAL, params: { skipped: 1 } },
        { code: SPAM_RULE_HINTS.FEW_MATCHED, params: { min: minMatchedForShare } },
        { code: SPAM_RULE_HINTS.THIN, params: { sampleSize: 2, min: thinOrders } },
      ],
    } satisfies SpamRuleBacktestView);
  });

  it("never counts business A's orders for business B, and refuses B on A's store", async () => {
    // Act
    const ownStore = await backtest(b.owner, b.stores[0], BIG);
    const aStore = await backtest(b.owner, b.stores[0], BIG, `?storeId=${a.stores[0].storeId}`);

    // Assert
    expect((ownStore.body as SpamRuleBacktestView).sampleSize).toBe(1);
    expect(aStore.status).toBe(403);
  });

  it('refuses a manager on a store outside its grant, a caller with no session, and an invalid draft', async () => {
    // Act
    const otherStore = await backtest(manager, a.stores[0], BIG, `?storeId=${a.stores[1].storeId}`);
    const nobody = await backtest({ label: 'nobody' }, a.stores[0], BIG);
    const invalid = await backtest(manager, a.stores[0], { ...BIG, conditions: [] });

    // Assert
    expect(otherStore.status).toBe(403);
    expect([401, 403]).toContain(nobody.status);
    expect(invalid.status).toBe(400);
  });

  it('refuses a caller who may only view, and a buyer-data draft to a manager who cannot see full phones', async () => {
    // Act
    const viewOnly = await backtest(viewer, a.stores[0], BIG);
    const phoneWithoutGrant = await backtest(manager, a.stores[0], BY_PHONE);
    const quantityOnly = await backtest(manager, a.stores[0], BIG);
    const phoneByOwner = await backtest(a.owner, a.stores[0], BY_PHONE);

    // Assert
    expect(viewOnly.status).toBe(403);
    expect(phoneWithoutGrant.status).toBe(403);
    expect(quantityOnly.status).toBe(200);
    expect(phoneByOwner.status).toBe(200);
    expect((phoneByOwner.body as SpamRuleBacktestView).matched).toBe(thinOrders);
  });
});
