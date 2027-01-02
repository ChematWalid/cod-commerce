import {
  type AdSpendsView,
  type AdSpendView,
  BUSINESS_TIME_ZONE,
  dayOf,
  daysAfter,
  type ExpenseEntriesView,
  type ExpenseEntryView,
  type ExpensesView,
  type ExpenseView,
  type PostedView,
  type ProductSettingsInput,
} from '@cod/shared';
import type { BusinessFixture, StoreFixture, StoreRestAnswer } from '@cod/testing';
import { expect } from 'vitest';
import type { financeApiKit } from './finance-api-kit';

type Body = Readonly<Record<string, unknown>>;

const CREATE_PRODUCT = `mutation ($input: CreateCatalogProductInput!) {
  createCatalogProduct(input: $input) { product { id } }
}`;

export const today = (): string => dayOf(new Date(), BUSINESS_TIME_ZONE);
export const dayFromToday = (days: number): string => daysAfter(today(), days);

export const idOf = (answer: StoreRestAnswer, status = 201): string => {
  expect(answer.status, answer.text).toBe(status);
  const { id } = answer.body as PostedView;
  if (id === null) throw new Error('nothing was written');
  return id;
};

export const DELIVERY_SETTINGS: ProductSettingsInput = {
  nameInDelivery: 'Parcel',
  isFragile: false,
  allowParcelOpening: true,
  allowOutOfStockOrders: true,
  soldOut: false,
  quantityRules: { enabled: false, min: 1, step: 1 },
};

export function costsKit(kit: ReturnType<typeof financeApiKit>) {
  const rent = (body: Body = {}): Body => ({
    ...{ schedule: 'once', category: 'rent', name: 'Rent', amount: 20_000, startsOn: today(), ...body },
  });
  const add = async (body: Body = {}): Promise<string> => idOf(await kit.addExpense(rent(body)));
  const expenseOf = async (id: string): Promise<ExpenseView> => {
    const { body, text } = await kit.expenses({ limit: '100' });
    const found = (body as ExpensesView).rows.find((expense) => expense.id === id);
    if (found === undefined) throw new Error(text);
    return found;
  };
  const bookedOf = async (expenseId: string): Promise<readonly ExpenseEntryView[]> => {
    const { body } = await kit.expenseEntries({ limit: '100' });
    return (body as ExpenseEntriesView).rows.flatMap((entry) =>
      entry.kind === 'cost' && entry.expenseId === expenseId ? [entry] : [],
    );
  };
  const entryIdOf = async (expenseId: string): Promise<string> => {
    const [entry] = await bookedOf(expenseId);
    if (entry === undefined) throw new Error(`the cost ${expenseId} was never booked`);
    return entry.id;
  };
  const spendOf = async (id: string): Promise<AdSpendView> => {
    const { body, text } = await kit.adSpends({ limit: '100' });
    const found = (body as AdSpendsView).rows.find((spend) => spend.id === id);
    if (found === undefined) throw new Error(text);
    return found;
  };
  const productIn = async (
    business: BusinessFixture,
    store: StoreFixture,
    product: { readonly title?: string; readonly status?: string; readonly settings?: ProductSettingsInput } = {},
  ): Promise<string> => {
    await kit.store().asOwner(business, store);
    const input = { title: `Product of ${store.id}`, price: 1_000, status: 'active', ...product };
    const made = await kit
      .store()
      .gql<{ createCatalogProduct: { product: { id: string } } }>(CREATE_PRODUCT, { input });
    return made.createCatalogProduct.product.id.replace(/^T_/, '');
  };
  const deleteProduct = (productId: string): Promise<unknown> =>
    kit.sql('UPDATE product SET "deletedAt" = now() WHERE id = $1', [productId]);
  return { rent, add, expenseOf, bookedOf, entryIdOf, spendOf, productIn, deleteProduct };
}
