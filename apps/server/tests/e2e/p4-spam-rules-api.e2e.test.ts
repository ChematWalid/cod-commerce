import {
  type SavedSpamRule,
  SPAM_ERROR_CODES,
  SPAM_RULE_ISSUES,
  SPAM_RULE_LIMITS,
  type SpamRuleDraft,
  type SpamRuleSchemaView,
} from '@cod/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Caller } from '../isolation/http';
import type { IntakeBusiness } from '../isolation/intake-world';
import { restAs, type SpamBusiness, spamSuite, storeLimitedMember } from '../isolation/spam-world';
import { E2E_PORTS } from './support/ports';

const BOOT_TIMEOUT_MS = 300_000;
const RULE: SpamRuleDraft = {
  name: 'Big orders in Algiers',
  enabled: true,
  action: 'spam',
  conditions: [
    { field: 'wilaya', op: 'in_list', value: [16] },
    { field: 'quantity', op: 'gte', value: 5 },
  ],
};
/** Ids of the rules planted by SQL, far from any snowflake the server hands out. */
const PLANTED_ID = 8_200_000_000_000_000_000n;

const UPDATE = { ...RULE, expectedUpdatedAt: new Date(0).toISOString() };
const A_TIME = expect.any(String) as unknown;

const namesOf = (body: unknown): string[] => (body as SavedSpamRule[]).map((rule) => rule.name);
const codeOf = (body: unknown): unknown => (body as { code?: unknown }).code;

/**
 * A store's spam rules of P4.S6 (Task 2, D4600, D4608): every endpoint of `/spam/rules`, the 25-rule cap under the
 * store lock, and isolation: a rule of another store or business reads as unknown (404), a store outside the
 * caller's grant is refused (403), and a list shows the named store's rules only.
 */
describe('P4 spam rules API', () => {
  const spam = spamSuite('p4-spam-rules-api', E2E_PORTS.p4SpamRules);
  let a: SpamBusiness;
  let b: SpamBusiness;
  let member: Caller;
  /** A REST call as `caller` with `store` active; `request` is `'METHOD /path'`. */
  const call = (caller: Caller, store: IntakeBusiness, request: string, body?: unknown) => {
    const [method, path] = request.split(' ') as ['GET' | 'PUT' | 'PATCH' | 'POST' | 'DELETE', string];
    return restAs(spam, caller, store, { method, path, body });
  };

  beforeAll(async () => {
    ({ a, b } = await spam.init());
    member = await storeLimitedMember(spam, a, a.stores[0], ['orders.spam.view', 'orders.spam.manage']);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await spam.destroy();
  });

  it('serves the rule schema, limits and templates to a viewer', async () => {
    // Act
    const answer = await call(member, a.stores[0], 'GET /spam/rules/schema');

    // Assert
    const view = answer.body as SpamRuleSchemaView;
    expect(answer.status).toBe(200);
    expect(view.limits).toEqual(SPAM_RULE_LIMITS);
    expect(view.schema.fields.map((field) => field.id)).toContain('wilaya');
    expect(view.templates.length).toBeGreaterThan(0);
  });

  it("adds, lists, updates and deletes one store's rules; the other store and business B see none", async () => {
    // Act
    const created = await call(a.owner, a.stores[0], 'POST /spam/rules', RULE);
    const inSecond = await call(a.owner, a.stores[0], `POST /spam/rules?storeId=${a.stores[1].storeId}`, {
      ...RULE,
      name: 'Second store',
    });
    const listed = await call(a.owner, a.stores[0], 'GET /spam/rules');
    const listedSecond = await call(a.owner, a.stores[0], `GET /spam/rules?storeId=${a.stores[1].storeId}`);
    const listedB = await call(b.owner, b.stores[0], 'GET /spam/rules');
    const { id, updatedAt } = created.body as SavedSpamRule;
    const update = { ...RULE, enabled: false, expectedUpdatedAt: updatedAt };
    const updated = await call(a.owner, a.stores[0], `PUT /spam/rules/${id}`, update);
    const outdated = await call(a.owner, a.stores[0], `PUT /spam/rules/${id}`, update);
    const switched = await call(a.owner, a.stores[0], `PATCH /spam/rules/${id}`, { enabled: true });
    const removed = await call(a.owner, a.stores[0], `DELETE /spam/rules/${id}`);
    const again = await call(a.owner, a.stores[0], `DELETE /spam/rules/${id}`);
    const after = await call(a.owner, a.stores[0], 'GET /spam/rules');

    // Assert
    expect([created.status, created.body]).toEqual([201, { ...RULE, id, position: 0, updatedAt: A_TIME }]);
    expect(inSecond.status).toBe(201);
    expect(namesOf(listed.body)).toEqual(['Big orders in Algiers']);
    expect(namesOf(listedSecond.body)).toEqual(['Second store']);
    expect(listedB.body).toEqual([]);
    expect([updated.status, updated.body]).toEqual([
      200,
      { ...RULE, enabled: false, id, position: 0, updatedAt: A_TIME },
    ]);
    expect([outdated.status, codeOf(outdated.body)]).toEqual([409, SPAM_ERROR_CODES.RULE_OUTDATED]);
    expect([switched.status, switched.body]).toEqual([200, { ...RULE, id, position: 0, updatedAt: A_TIME }]);
    expect([removed.status, again.status, codeOf(again.body)]).toEqual([204, 404, SPAM_ERROR_CODES.RULE_NOT_FOUND]);
    expect(after.body).toEqual([]);
  });

  it('refuses an invalid draft with each field path and its stable code', async () => {
    // Act
    const answers = await Promise.all(
      [
        { ...RULE, name: '' },
        { ...RULE, conditions: [{ field: 'product', op: 'has_any', value: ['1'] }] },
        { ...RULE, conditions: [{ field: 'ip_orders', op: 'gte', value: { count: 3, window: '24h' } }] },
      ].map((body) => call(a.owner, a.stores[0], 'POST /spam/rules', body)),
    );
    const updated = await call(a.owner, a.stores[0], 'PUT /spam/rules/1', { ...UPDATE, enabled: 'yes' });

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual([400, 400, 400]);
    expect(answers.map((answer) => (answer.body as { issues: { path: string; code: string }[] }).issues)).toEqual([
      [{ path: 'name', code: SPAM_RULE_ISSUES.NAME_REQUIRED }],
      [{ path: 'conditions.0.value', code: SPAM_RULE_ISSUES.FIELD_UNAVAILABLE, params: expect.anything() as unknown }],
      [{ path: 'conditions.0.value', code: SPAM_RULE_ISSUES.FIELD_CANNOT_HOLD, params: { field: 'ip_orders' } }],
    ]);
    expect([updated.status, (updated.body as { fields: string[] }).fields]).toEqual([400, ['enabled']]);
  });

  it("never reads, updates, deletes or reorders another store's or business's rule", async () => {
    // Arrange
    const created = await call(a.owner, a.stores[1], `POST /spam/rules?storeId=${a.stores[1].storeId}`, RULE);
    const { id } = created.body as SavedSpamRule;
    const ofA1 = `?storeId=${a.stores[1].storeId}`;

    // Act
    const byB = await Promise.all([
      call(b.owner, b.stores[0], `PUT /spam/rules/${id}`, UPDATE),
      call(b.owner, b.stores[0], `PATCH /spam/rules/${id}`, { enabled: false }),
      call(b.owner, b.stores[0], `DELETE /spam/rules/${id}`),
      call(b.owner, b.stores[0], 'PUT /spam/rules/order', { ids: [id] }),
    ]);
    const byOtherStore = await Promise.all([
      call(a.owner, a.stores[0], `PUT /spam/rules/${id}`, UPDATE),
      call(a.owner, a.stores[0], `PATCH /spam/rules/${id}`, { enabled: false }),
      call(a.owner, a.stores[0], `DELETE /spam/rules/${id}`),
    ]);
    const outsideGrant = await Promise.all([
      call(b.owner, b.stores[0], `GET /spam/rules${ofA1}`),
      call(member, a.stores[0], `GET /spam/rules${ofA1}`),
      call(member, a.stores[0], `POST /spam/rules${ofA1}`, RULE),
      call(member, a.stores[0], `PUT /spam/rules/${id}${ofA1}`, UPDATE),
      call(member, a.stores[0], `PATCH /spam/rules/${id}${ofA1}`, { enabled: false }),
      call(member, a.stores[0], `DELETE /spam/rules/${id}${ofA1}`),
      call(member, a.stores[0], `PUT /spam/rules/order${ofA1}`, { ids: [id] }),
    ]);
    const own = await call(member, a.stores[0], 'POST /spam/rules', RULE);
    const kept = await call(a.owner, a.stores[0], `GET /spam/rules${ofA1}`);

    // Assert
    expect([...byB, ...byOtherStore].map((answer) => [answer.status, codeOf(answer.body)])).toEqual(
      Array.from({ length: 7 }, () => [404, SPAM_ERROR_CODES.RULE_NOT_FOUND]),
    );
    expect(outsideGrant.map((answer) => answer.status)).toEqual([403, 403, 403, 403, 403, 403, 403]);
    expect(own.status).toBe(201);
    expect((kept.body as SavedSpamRule[]).map((rule) => [rule.id, rule.name])).toContainEqual([id, RULE.name]);
  });

  it('reorders the store in one call; a partial or repeated order is refused', async () => {
    // Arrange
    const store = b.stores[1];
    const ids: string[] = [];
    for (const name of ['One', 'Two', 'Three']) {
      ids.push(((await call(b.owner, store, 'POST /spam/rules', { ...RULE, name })).body as SavedSpamRule).id);
    }
    const [one = '', two = '', three = ''] = ids;

    // Act
    const reordered = await call(b.owner, store, 'PUT /spam/rules/order', { ids: [three, one, two] });
    const partial = await call(b.owner, store, 'PUT /spam/rules/order', { ids: [three, one] });
    const repeated = await call(b.owner, store, 'PUT /spam/rules/order', { ids: [three, one, one] });
    const listed = await call(b.owner, store, 'GET /spam/rules');

    // Assert
    expect([reordered.status, namesOf(reordered.body)]).toEqual([200, ['Three', 'One', 'Two']]);
    expect([partial.status, partial.body]).toEqual([400, { code: SPAM_ERROR_CODES.INVALID_INPUT, fields: ['ids'] }]);
    expect(repeated.status).toBe(400);
    expect((listed.body as SavedSpamRule[]).map((rule) => [rule.name, rule.position])).toEqual([
      ['Three', 0],
      ['One', 1],
      ['Two', 2],
    ]);
  });

  it(`lets exactly one of two concurrent adds take the ${String(SPAM_RULE_LIMITS.maxRules)}th place`, async () => {
    // Arrange
    const store = b.stores[0];
    for (let index = 0; index < SPAM_RULE_LIMITS.maxRules - 1; index += 1) {
      await spam.sql(
        `INSERT INTO spam_rule (id, "businessId", "storeId", name, enabled, action, conditions, position,
         "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, true, 'flag', $5::jsonb, $6, now(), now())`,
        [
          String(PLANTED_ID + BigInt(index)),
          b.businessId,
          store.storeId,
          `Planted ${String(index)}`,
          JSON.stringify(RULE.conditions),
          index,
        ],
      );
    }

    // Act
    const answers = await Promise.all([
      call(b.owner, store, 'POST /spam/rules', { ...RULE, name: 'Racer one' }),
      call(b.owner, store, 'POST /spam/rules', { ...RULE, name: 'Racer two' }),
    ]);
    const listed = await call(b.owner, store, 'GET /spam/rules');

    // Assert
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
    expect(answers.map((answer) => codeOf(answer.body))).toContain(SPAM_ERROR_CODES.RULES_FULL);
    expect((listed.body as SavedSpamRule[]).length).toBe(SPAM_RULE_LIMITS.maxRules);
  });

  it('masks buyer-data values for a member without view-phone, who cannot save or write them (D4614)', async () => {
    // Arrange
    const conditions = [
      { field: 'phone', op: 'in_list', value: ['+213555123411'] },
      { field: 'name', op: 'contains', value: ['Karim'] },
    ];
    const created = await call(a.owner, a.stores[0], 'POST /spam/rules', { ...RULE, name: 'Ban list', conditions });
    const { id } = created.body as SavedSpamRule;
    const ruleIn = (body: unknown) => (body as SavedSpamRule[]).find((rule) => rule.id === id);

    // Act
    const masked = ruleIn((await call(member, a.stores[0], 'GET /spam/rules')).body);
    const full = ruleIn((await call(a.owner, a.stores[0], 'GET /spam/rules')).body);
    const maskedDraft = {
      ...RULE,
      name: 'Ban list',
      conditions: masked?.conditions ?? [],
      expectedUpdatedAt: masked?.updatedAt,
    };
    const savedBack = await call(member, a.stores[0], `PUT /spam/rules/${id}`, maskedDraft);
    const typed = await call(member, a.stores[0], `PUT /spam/rules/${id}`, { ...maskedDraft, conditions });
    const switched = await call(member, a.stores[0], `PATCH /spam/rules/${id}`, { enabled: false });
    const after = ruleIn((await call(a.owner, a.stores[0], 'GET /spam/rules')).body);
    await call(a.owner, a.stores[0], `DELETE /spam/rules/${id}`);

    // Assert
    expect(masked?.conditions.map((condition) => condition.value)).toEqual([['0555 •• •• 11'], ['•••']]);
    expect(full?.conditions).toEqual(conditions);
    expect([savedBack.status, typed.status, switched.status]).toEqual([400, 403, 403]);
    expect(after?.conditions).toEqual(conditions);
  });
});
