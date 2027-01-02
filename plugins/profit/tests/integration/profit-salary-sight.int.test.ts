import { FINANCE_ROUTES, type PermissionKey, type ProfitChangesView } from '@cod/shared';
import { type StoreRestAnswer, withoutGenerated } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { costsKit, dayFromToday } from '../../../finance/tests/integration/costs-kit';
import { thisMonth } from '../../../finance/tests/integration/salaries-kit';
import { profitKit } from './profit-kit';
import { viewsHttpKit } from './views-http-kit';

const kit = profitKit(1023);
const { a, askChanges, askHealth, askReport, newId, sql, store } = kit;
const { add, productIn } = costsKit(kit);
const { askProducts, askWilayas, askAds } = viewsHttpKit(kit);

const VIEW: PermissionKey = 'finance.profit.view';
const VIEW_COSTS: PermissionKey = 'finance.expenses.view';
const DAY = dayFromToday(-35);
const PAID_FOR = { from: DAY, to: DAY };
const SALARY_OR_PERSON = /salar|رواتب|راتب|employee|member/i;
const [NAME, MEMBER_ID] = ['Depot rent', newId()];
let [rentId, productId] = ['', ''];

beforeAll(async () => {
  productId = await productIn(a(), a().stores[0]);
  await store().asOwner(a());
  rentId = await add({ schedule: 'once', name: NAME, startsOn: DAY });
  await sql(
    `INSERT INTO expense_entry (id, "businessId", "salaryPaymentId", "administratorId", "memberId", "dueOn", amount, "createdAt")
       VALUES ($1, $2, $3, 1, $4, $5, 41234, now())`,
    [newId(), a().businessId, newId(), MEMBER_ID, DAY],
  );
});

const ROUTES: readonly (readonly [string, () => Promise<StoreRestAnswer>])[] = [
  ['report', () => askReport(PAID_FOR)],
  ['report of one store', () => askReport({ ...PAID_FOR, storeId: a().stores[0].id })],
  ['checklist', () => askHealth(PAID_FOR)],
  ['changes', () => askChanges(PAID_FOR)],
  ['changes of one store', () => askChanges({ ...PAID_FOR, storeId: a().stores[0].id })],
  ['products', () => askProducts(PAID_FOR)],
  ['wilayas', () => askWilayas(productId, PAID_FOR)],
  ['ads', () => askAds(productId, PAID_FOR)],
];

describe('of the salary paid on a day', () => {
  it.each(ROUTES)('the %s say to who sees only the profit neither that it is one, nor whose', async (_name, ask) => {
    await store().signInAsMember(a(), [VIEW]);

    const { status, text } = await ask();

    expect(status, text).toBe(200);
    expect(text).not.toMatch(SALARY_OR_PERSON);
    for (const told of [NAME, rentId, MEMBER_ID]) expect(text).not.toContain(told);
  });

  it('the list of changes reads the same for it as for a rent, unless one sees costs', async () => {
    await store().signInAsMember(a(), [VIEW]);
    const hidden = (await askChanges(PAID_FOR)).body as ProfitChangesView;
    await store().signInAsMember(a(), [VIEW, VIEW_COSTS]);
    const shown = (await askChanges(PAID_FOR)).body as ProfitChangesView;

    expect(shown.rows.map(({ kind }) => kind).sort()).toEqual(['expense-changed', 'salary-changed']);
    const [first, second] = hidden.rows.map((row) => ({ ...row, recordedAt: null }));
    expect(hidden.rows).toHaveLength(2);
    expect(first).toEqual(second);
    expect(first).toMatchObject({ kind: 'some-cost-changed', day: DAY, storeId: null, expenseId: null });
  });

  it.each([FINANCE_ROUTES.expenses, FINANCE_ROUTES.expenseEntries, `${FINANCE_ROUTES.salaries}?month=${thisMonth()}`])(
    '%s says nothing at all to who sees only the profit',
    async (path) => {
      await store().signInAsMember(a(), [VIEW]);

      const { status, text } = await store().rest('GET', path);

      expect(status).toBe(403);
      expect(withoutGenerated(text)).not.toMatch(/41234|Depot rent/);
    },
  );
});
