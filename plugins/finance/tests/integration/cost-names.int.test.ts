import { type AdSpendsView, type ExpenseEntriesView, type ExpensesView, FINANCE_ERROR_CODES as C } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { costsKit, DELIVERY_SETTINGS, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { refusalsKit } from './refusals-kit';

const kit = financeApiKit(858);
const { a, b, store } = kit;
const { add, rent, bookedOf, entryIdOf, spendOf, productIn, deleteProduct } = costsKit(kit);
const { refusedWithoutAWrite } = refusalsKit(kit);
const spent = { platform: 'meta', currency: 'DZD', amount: 5, spentOn: today() };

const LISTS = [
  ['costs', 'finance.expenses.view', () => kit.expenses({ limit: '100' })],
  ['recorded costs', 'finance.expenses.view', () => kit.expenseEntries({ limit: '100' })],
  ['ad spend', 'finance.ad-spend.view', () => kit.adSpends({ limit: '100' })],
] as const;

type Tied = Readonly<Record<'storeId' | 'productId', string>>;

async function tiedTo(business: BusinessFixture, title: string) {
  const storeId = business.stores[0].id;
  const productId = await productIn(business, business.stores[0], { title, settings: DELIVERY_SETTINGS });
  const costId = await add({ name: `Cost of ${title}`, storeId, productId });
  const spendId = idOf(await kit.recordAdSpend({ ...spent, storeId, productId }));
  return { storeId, productId, costId, spendId };
}

let deleted: Awaited<ReturnType<typeof tiedTo>>;

beforeAll(async () => {
  await tiedTo(b(), 'Lamp of B');
  await tiedTo(a(), 'Live lamp');
  deleted = await tiedTo(a(), 'Deleted lamp');
  await deleteProduct(deleted.productId);
});

describe('the name of the product', () => {
  it.each(LISTS)('is on %s, of a deleted product too, for who sees just that list', async (_list, key, read) => {
    await store().signInAsMember(a(), [key]);

    const answer = await read();

    const { rows } = answer.body as ExpensesView | ExpenseEntriesView | AdSpendsView;
    expect(answer.status, answer.text).toBe(200);
    expect(rows.map((row) => ('productName' in row ? row.productName : null)).sort()).toEqual([
      'Deleted lamp',
      'Live lamp',
    ]);
    expect(answer.text).not.toContain('Lamp of B');
  });
});

describe('a product deleted since, its delivery settings kept', () => {
  beforeAll(async () => {
    await store().asOwner(a());
  });

  it.each([
    ['cost', (tied: Tied) => kit.addExpense(rent(tied))],
    ['ad spend', (tied: Tied) => kit.recordAdSpend({ ...spent, ...tied })],
  ])('is refused for a new %s as an unknown one is', async (_entry, record) => {
    const { storeId, productId } = deleted;

    const ofDeleted = await refusedWithoutAWrite(() => record({ storeId, productId }), 404);
    const ofUnknown = await refusedWithoutAWrite(() => record({ storeId, productId: '2147483647' }), 404);

    expect(ofDeleted.body).toMatchObject({ code: C.PRODUCT_NOT_FOUND });
    expect(ofDeleted.body).toEqual(ofUnknown.body);
  });

  it('leaves its cost and ad spend to be corrected', async () => {
    const { costId, spendId } = deleted;

    idOf(await kit.correctExpense(await entryIdOf(costId), { amount: 15_000, note: 'typed wrong' }));
    idOf(await kit.correctAdSpend(spendId, { amount: 3, note: 'typed wrong' }));

    expect(await bookedOf(costId)).toMatchObject([{ amount: 15_000, productName: 'Deleted lamp' }]);
    expect(await spendOf(spendId)).toMatchObject({ amount: 3, productName: 'Deleted lamp' });
  });
});
