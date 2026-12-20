import { randomUUID } from 'node:crypto';
import type { SpamRuleDraft, SpamRuleView } from '@cod/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fieldOf } from '../isolation/http';
import { acceptedOf, type IntakeBusiness } from '../isolation/intake-world';
import { JUNK_PHONE, restAs, type SpamBusiness, spamSuite, submitFrom } from '../isolation/spam-world';
import { E2E_PORTS } from './support/ports';

const BOOT_TIMEOUT_MS = 300_000;
const IN_ALGIERS = { field: 'wilaya', op: 'in_list', value: [16] };
const BIG_IN_ALGIERS: SpamRuleDraft = {
  name: 'Big orders in Algiers',
  enabled: true,
  action: 'spam',
  conditions: [IN_ALGIERS, { field: 'quantity', op: 'gte', value: 5 }],
};
const COD_ORDER_RISK = `query ($storeId: String) {
  codOrders(storeId: $storeId, first: 100) { items { id riskLevel riskReasons } }
}`;
const channelOf = (store: IntakeBusiness) => ({ label: store.label, token: store.channelToken });
/** Synthetic mobiles, one per submit, so no duplicate or phone velocity mixes in. */
let phoneSeq = 0;
const nextPhone = (): string => `05550004${String((phoneSeq += 1)).padStart(2, '0')}`;

/**
 * P4.S6 rule evaluation through the full server (D4603, D4610 b): each store's rules weigh its storefront submits in
 * order. A To Spam match is held with `RULE` and its rule id (no order number spent), Always accept stops a built-in
 * hold, a Flag match is placed and listed as suspicious, a device velocity window counts, and a rule of one store never
 * touches another store or business B.
 */
describe('P4 spam rules evaluated on storefront submits', () => {
  const spam = spamSuite('p4-spam-rules-eval', E2E_PORTS.p4SpamRulesEval);
  let a: SpamBusiness;
  let b: SpamBusiness;

  /** Saves `draft` as the next rule of `store` through the API; its view. */
  const ruleIn = async (business: SpamBusiness, store: IntakeBusiness, draft: SpamRuleDraft): Promise<SpamRuleView> => {
    const answer = await restAs(spam, business.owner, store, { method: 'POST', path: '/spam/rules', body: draft });
    if (answer.status !== 201)
      throw new Error(`rule not saved: ${String(answer.status)} ${JSON.stringify(answer.body)}`);
    return answer.body as SpamRuleView;
  };
  /** Submits in `store`; the order number when placed, `null` when held. */
  const trackOf = async (store: IntakeBusiness, spec: { quantity?: number; deviceId?: string; phone?: string } = {}) =>
    acceptedOf(await submitFrom(spam, store, { phone: spec.phone ?? nextPhone(), ...spec })).track;
  const heldWith = async (
    store: IntakeBusiness,
    spec: { quantity?: number; deviceId?: string; phone?: string } = {},
  ) => {
    const { id, track } = acceptedOf(await submitFrom(spam, store, { phone: spec.phone ?? nextPhone(), ...spec }));
    const [hold] = await spam.sql<{ reasons: string[]; reasonParams: Record<string, unknown> | null }>(
      'SELECT reasons, "reasonParams" FROM intake_hold WHERE id = $1',
      [id],
    );
    return { track, reasons: hold?.reasons ?? [], params: hold?.reasonParams ?? null };
  };

  beforeAll(async () => {
    ({ a, b } = await spam.init());
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await spam.destroy();
  });

  it('holds wilaya 16 with 5 units for the rule, spending no order number, and places 1 unit', async () => {
    // Arrange
    const rule = await ruleIn(a, a.stores[0], BIG_IN_ALGIERS);

    // Act
    const held = await heldWith(a.stores[0], { quantity: 5 });
    const placed = await trackOf(a.stores[0], { quantity: 1 });

    // Assert
    expect(held).toEqual({ track: null, reasons: ['RULE'], params: { RULE: { ruleId: rule.id } } });
    expect(placed).toBe('#00000001');
  });

  it("never applies store A1's rule to store A2 or to business B", async () => {
    // Arrange
    await ruleIn(a, a.stores[0], { ...BIG_IN_ALGIERS, name: 'Only in A1' });

    // Act
    const inA1 = await heldWith(a.stores[0], { quantity: 5 });
    const inA2 = await trackOf(a.stores[1], { quantity: 5 });
    const inB = await trackOf(b.stores[0], { quantity: 5 });

    // Assert
    expect(inA1).toMatchObject({ track: null, reasons: ['RULE'] });
    expect(inA2).not.toBeNull();
    expect(inB).not.toBeNull();
  });

  it('places an order a Flag rule matches, listed in codOrders as suspicious with the rule (D4605)', async () => {
    // Arrange
    const store = a.stores[0];
    const flag = await ruleIn(a, store, {
      name: 'Two units in Algiers',
      enabled: true,
      action: 'flag',
      conditions: [IN_ALGIERS, { field: 'quantity', op: 'gte', value: 2 }],
    });

    // Act
    const { id, track } = acceptedOf(await submitFrom(spam, store, { phone: nextPhone(), quantity: 2 }));
    const listed = await spam.http.graphql(a.owner, COD_ORDER_RISK, { storeId: store.storeId }, channelOf(store));

    // Assert
    expect(track).not.toBeNull();
    const { items } = fieldOf(listed, 'codOrders') as { items: { id: string }[] };
    expect(items.find((item) => item.id === id)).toEqual({
      id,
      riskLevel: 'suspicious',
      riskReasons: [`RULE:${flag.id}`],
    });
  });

  it('lets Always accept place a junk number the built-in JUNK_PHONE holds in the store without it', async () => {
    // Arrange
    await ruleIn(b, b.stores[0], {
      name: 'Our own test line',
      enabled: true,
      action: 'accept',
      conditions: [{ field: 'phone', op: 'in_list', value: [JUNK_PHONE] }],
    });

    // Act
    const accepted = await trackOf(b.stores[0], { phone: JUNK_PHONE });
    const elsewhere = await heldWith(b.stores[1], { phone: JUNK_PHONE });

    // Assert
    expect(accepted).not.toBeNull();
    expect(elsewhere).toMatchObject({ track: null, reasons: ['JUNK_PHONE'] });
  });

  it("holds a device's third submit in 24 h for device_orders 3 or more, not its second", async () => {
    // Arrange
    const rule = await ruleIn(a, a.stores[1], {
      name: 'Busy device',
      enabled: true,
      action: 'spam',
      conditions: [{ field: 'device_orders', op: 'gte', value: { count: 3, window: '24h' } }],
    });
    const deviceId = randomUUID();

    // Act
    const first = await trackOf(a.stores[1], { deviceId });
    const second = await trackOf(a.stores[1], { deviceId });
    const third = await heldWith(a.stores[1], { deviceId });

    // Assert
    expect([first, second].every((track) => track !== null)).toBe(true);
    expect(third).toEqual({ track: null, reasons: ['RULE'], params: { RULE: { ruleId: rule.id } } });
  });

  it('skips a disabled rule and follows the list order, changed by a reorder', async () => {
    // Arrange
    const store = b.stores[1];
    const off = await ruleIn(b, store, { name: 'Off', enabled: false, action: 'spam', conditions: [IN_ALGIERS] });
    const accept = await ruleIn(b, store, {
      name: 'Accept',
      enabled: true,
      action: 'accept',
      conditions: [IN_ALGIERS],
    });
    const hold = await ruleIn(b, store, { name: 'Hold', enabled: true, action: 'spam', conditions: [IN_ALGIERS] });

    // Act
    const acceptFirst = await trackOf(store);
    const reordered = await restAs(spam, b.owner, store, {
      method: 'PUT',
      path: '/spam/rules/order',
      body: { ids: [off.id, hold.id, accept.id] },
    });
    const holdFirst = await heldWith(store);

    // Assert
    expect(acceptFirst).not.toBeNull();
    expect(reordered.status).toBe(200);
    expect(holdFirst).toEqual({ track: null, reasons: ['RULE'], params: { RULE: { ruleId: hold.id } } });
  });
});
