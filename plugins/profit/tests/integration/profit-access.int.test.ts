import { FEATURE_KEYS, type PermissionKey, type Pnl, registerFeatureGate } from '@cod/shared';
import { ForbiddenError } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { refusalOf } from '../../../finance/tests/integration/collections-kit';
import { EVERY_KEY, refusalsKit } from '../../../finance/tests/integration/refusals-kit';
import { AROUND_NOW, DECEMBER, groupIn, profitKit } from './profit-kit';

let isInPlan = true;
registerFeatureGate({
  assertEnabled: (feature) =>
    isInPlan || feature !== FEATURE_KEYS.Finance ? Promise.resolve() : Promise.reject(new ForbiddenError()),
});

const kit = profitKit(1005);
const { a, b, askReport, askHealth, askChanges, report, stolen, store } = kit;
const { anonymously, without, refusedWithoutAWrite } = refusalsKit(kit);
const VIEW: PermissionKey = 'finance.profit.view';
const ROUTES = [
  ['report', askReport],
  ['checklist', askHealth],
  ['list of changes', askChanges],
] as const;

beforeAll(async () => {
  await store().asOwner(a());
  await stolen('Stolen from A', 1, 900);
});

describe.each(ROUTES)('the %s', (_name, ask) => {
  it('answers for an archived store, whose past still counts in the whole', async () => {
    await store().asOwner(a());
    const storeId = a().stores[1].id;
    await kit.sql(`UPDATE store SET status = 'archived' WHERE id = $1`, [storeId]);

    const { status } = await ask({ ...DECEMBER, storeId });
    await kit.sql(`UPDATE store SET status = 'active' WHERE id = $1`, [storeId]);

    expect(status).toBe(200);
  });

  it('refuses a caller who is not signed in', async () => {
    await anonymously();

    await refusedWithoutAWrite(() => ask(), 403);
  });

  it('refuses a member with every finance key but its own', async () => {
    await without(VIEW);

    await refusedWithoutAWrite(() => ask(), 403);
  });

  it('refuses a member with its key on one store of two', async () => {
    await store().signInAsMember(a(), EVERY_KEY, [a().stores[0]]);

    await refusedWithoutAWrite(() => ask(), 403);
    await refusedWithoutAWrite(() => ask({ ...DECEMBER, storeId: a().stores[0].id }), 403);
  });

  it('refuses the owner while finance is not in the plan', async () => {
    await store().asOwner(a());
    isInPlan = false;

    const { status } = await ask();
    isInPlan = true;

    expect(status).toBe(403);
  });

  it('opens with its one key', async () => {
    await store().signInAsMember(a(), [VIEW]);

    expect((await ask()).status).toBe(200);
  });

  it.each<[string, Readonly<Record<string, string>>]>([
    ['367 days', { from: '2026-01-01', to: '2027-01-02' }],
    ['an end before the start', { from: '2026-12-31', to: '2026-12-30' }],
    ['a day that does not exist', { from: '2026-02-30', to: '2026-03-01' }],
    ['the last day a date can name', { from: '9999-12-31', to: '9999-12-31' }],
    ['a day of year 0', { from: '0000-12-31', to: '0001-01-01' }],
    ['no days', {}],
  ])('refuses %s', async (_, query) => {
    await store().asOwner(a());

    expect(refusalOf(await ask(query))).toEqual([422, 'finance.invalid-input']);
  });

  it('takes 366 days', async () => {
    await store().asOwner(a());

    expect((await ask({ from: '2026-01-01', to: '2027-01-01' })).status).toBe(200);
  });

  it("does not find another business's store, nor one that never was", async () => {
    await store().asOwner(a());
    const answers = [
      await ask({ ...DECEMBER, storeId: b().stores[0].id }),
      await ask({ ...DECEMBER, storeId: '9007199254740919' }),
    ];

    expect(answers.map(refusalOf)).toEqual([
      [404, 'finance.store-not-found'],
      [404, 'finance.store-not-found'],
    ]);
    expect(answers[0]?.text).toBe(answers[1]?.text);
  });
});

describe('the values of the report', () => {
  it('name no category for who may not see what costs were for', async () => {
    await store().signInAsMember(a(), [VIEW]);
    const hidden = await askReport(AROUND_NOW);
    await store().signInAsMember(a(), [VIEW, 'finance.expenses.view']);
    const shown = await report(AROUND_NOW);

    expect(hidden.text).not.toContain('categories');
    expect(groupIn(shown, 'expenses')?.parts).toEqual([{ line: 'expenses', amount: 0, categories: [] }]);
    expect((hidden.body as Pnl).netProfit).toEqual(shown.netProfit);
  });

  it("hold nothing of another business's", async () => {
    await store().asOwner(a());
    const ofA = await report(AROUND_NOW);
    await store().asOwner(b());
    const ofB = await report(AROUND_NOW);

    expect([ofA.netProfit.amount, ofB.netProfit.amount]).toEqual([-900, 0]);
  });
});
