import { MemberThrottle, RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import { expect, it, vi } from 'vitest';
import { costsKit } from '../../../finance/tests/integration/costs-kit';
import { DECEMBER, profitKit } from './profit-kit';
import { viewsHttpKit } from './views-http-kit';

const kit = profitKit(1022);
const { a, askChanges, askHealth, askReport, store } = kit;
const { productIn } = costsKit(kit);
const { askProducts, askWilayas, askAds } = viewsHttpKit(kit);

const BUDGET = 'finance-profit-actor';

it('every view of the profit spends the same budget of a member', async () => {
  const productId = await productIn(a(), a().stores[0]);
  await store().asOwner(a());
  const spend = vi.spyOn(kit.app().get(MemberThrottle), 'spend');

  await askReport();
  await askHealth();
  await askChanges();
  await askProducts({ ...DECEMBER, sort: 'profit' });
  await askWilayas(productId, DECEMBER);
  await askAds(productId, DECEMBER);

  const spent = spend.mock.calls.map(([policy, { businessId, userId }]) => [policy, businessId, userId].join());
  spend.mockRestore();
  expect(spent).toHaveLength(6);
  expect(new Set(spent).size).toBe(1);
  expect(spent[0]?.startsWith(`${BUDGET},${a().businessId},`)).toBe(true);
});

it.each([
  ['the report', () => askReport()],
  ['the products', () => askProducts(DECEMBER)],
])('a member who asks for %s too often is refused with 429, and another one is not', async (_name, ask) => {
  await store().signInAsMember(a(), ['finance.profit.view']);
  const burst = RATE_LIMIT_POLICIES[BUDGET].capacity * 2;

  const answers = await Promise.all(Array.from({ length: burst }, () => ask()));

  expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([200, 429]));
  await store().asOwner(a());
  expect((await ask()).status).toBe(200);
});
