import type { AdSpendsView, ExpenseEntriesView, ExpensesView } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { costsKit, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';

const kit = financeApiKit(858);
const { a, b, store } = kit;
const { add, productIn, deleteProduct } = costsKit(kit);
const spent = { platform: 'meta', currency: 'DZD', amount: 5, spentOn: today() };

const LISTS = [
  ['costs', 'finance.expenses.view', () => kit.expenses({ limit: '100' })],
  ['recorded costs', 'finance.expenses.view', () => kit.expenseEntries({ limit: '100' })],
  ['ad spend', 'finance.ad-spend.view', () => kit.adSpends({ limit: '100' })],
] as const;

async function tiedTo(business: BusinessFixture, title: string): Promise<string> {
  const storeId = business.stores[0].id;
  const productId = await productIn(business, business.stores[0], { title });
  await add({ name: `Cost of ${title}`, storeId, productId });
  idOf(await kit.recordAdSpend({ ...spent, storeId, productId }));
  return productId;
}

beforeAll(async () => {
  await tiedTo(b(), 'Lamp of B');
  await tiedTo(a(), 'Live lamp');
  await deleteProduct(await tiedTo(a(), 'Deleted lamp'));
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
