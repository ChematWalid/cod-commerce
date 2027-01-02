import { expect, it, vi } from 'vitest';
import { refusalOf } from '../../../finance/tests/integration/collections-kit';
import { costsKit } from '../../../finance/tests/integration/costs-kit';
import { heldTransaction } from '../../../finance/tests/integration/finance-kit';
import { PROFIT_RUNS_PER_BUSINESS } from '../../domain/constants';
import { ProfitRuns } from '../../infrastructure/profit-runs';
import { DECEMBER, profitKit } from './profit-kit';
import { viewsHttpKit } from './views-http-kit';

const limit = vi.hoisted(() => ({ ms: 20_000 }));
vi.mock('../../domain/constants', async (original) =>
  Object.defineProperty({ ...(await original<object>()) }, 'PROFIT_STATEMENT_MAX_MS', { get: () => limit.ms }),
);

const kit = profitKit(1023);
const { a, b, askChanges, askHealth, askReport, sql, store } = kit;
const { productIn } = costsKit(kit);
const { askProducts, askWilayas, askAds } = viewsHttpKit(kit);
const ownProduct = () => productIn(a(), a().stores[0]);

const ROUTES = [
  ['the report', () => askReport()],
  ['the checklist', () => askHealth()],
  ['the changes', () => askChanges()],
  ['the products', () => askProducts(DECEMBER)],
  ['the wilayas', async () => askWilayas(await ownProduct(), DECEMBER)],
  ['the ads', async () => askAds(await ownProduct(), DECEMBER)],
] as const;

it.each(ROUTES)(
  '%s of a range with too many orders are refused in words, and the next request works',
  async (_name, ask) => {
    await store().asOwner(a());

    limit.ms = 1;
    const refused = await ask();
    limit.ms = 20_000;
    const next = await ask();

    expect(refusalOf(refused)).toEqual([422, 'finance.range-too-large']);
    expect(next.status, next.text).toBe(200);
  },
);

it('leaves no time limit on a connection that was used', async () => {
  await store().asOwner(a());
  limit.ms = 1;
  await Promise.all(ROUTES.map(([, ask]) => ask()));
  limit.ms = 20_000;

  const settings = await Promise.all(
    Array.from({ length: 10 }, () => sql<{ statement_timeout: string }>('SHOW statement_timeout')),
  );

  expect(new Set(settings.flat().map((row) => row.statement_timeout))).toEqual(new Set(['0']));
});

it('a business with all its places taken is asked to wait, while another one reads its own profit', async () => {
  const runs = kit.app().get(ProfitRuns);
  const taken = await Promise.all(
    Array.from({ length: PROFIT_RUNS_PER_BUSINESS }, () =>
      heldTransaction(kit, a().businessId, (tx) => runs.run('report', tx, () => Promise.resolve())),
    ),
  );

  await store().asOwner(a());
  const refused = await askReport();
  await store().asOwner(b());
  const other = await askReport();
  await Promise.all(taken.map(({ commit }) => commit()));
  await store().asOwner(a());
  const after = await askReport();

  expect([refused.status, other.status, after.status]).toEqual([429, 200, 200]);
});
