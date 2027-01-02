import { randomUUID } from 'node:crypto';
import { type CarrierChargesView, FINANCE_ROUTES as R, type WalletsView, type WalletView } from '@cod/shared';
import { type BusinessFixture, type StoreKit, type StoreRestAnswer, type TwoBusinesses } from '@cod/testing';
import type { VendureConfig } from '@vendure/core';
import { beforeAll, expect } from 'vitest';
import { financeKit } from './finance-kit';

type Body = Readonly<Record<string, unknown>>;

export function financeApiKit(snowflakeWorkerId: number, after?: VendureConfig['plugins']) {
  const kit = financeKit(snowflakeWorkerId, after);
  let businesses: TwoBusinesses;
  let store: StoreKit;
  beforeAll(async () => {
    businesses = await kit.twoBusinesses();
    store = kit.storeKit();
  });

  const once = (method: 'POST' | 'PATCH' | 'PUT', path: string, body: Body): Promise<StoreRestAnswer> =>
    store.rest(method, path, { idempotencyKey: randomUUID(), ...body });
  const of = (route: string, walletId: string): string => route.replace(':id', walletId);
  const ofCarrier = (route: string, carrierId: string, entryId = ''): string =>
    route.replace(':agentId', carrierId).replace(':entryId', entryId);
  const calls = {
    wallets: () => store.rest('GET', R.wallets),
    create: (body: Body) => once('POST', R.wallets, body),
    update: (id: string, body: Body) => once('PATCH', of(R.wallet, id), body),
    setBalance: (id: string, body: Body) => once('POST', of(R.balance, id), body),
    record: (body: Body) => once('POST', R.movements, body),
    move: (body: Body) => once('POST', R.transfers, body),
    ledger: (query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${R.transactions}?${new URLSearchParams(query).toString()}`),
    charges: (carrierId: string, query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${ofCarrier(R.charges, carrierId)}?${new URLSearchParams(query).toString()}`),
    payCharges: (carrierId: string, body: Body) => once('POST', ofCarrier(R.chargePayments, carrierId), body),
    correctFee: (carrierId: string, entryId: string, body: Body) =>
      once('POST', ofCarrier(R.chargeCorrection, carrierId, entryId), body),
    undoPayment: (carrierId: string, entryId: string, body: Body) =>
      once('POST', ofCarrier(R.chargeUndo, carrierId, entryId), body),
    cashSummary: () => store.rest('GET', R.cashSummary),
    heldOrders: (carrierId: string, query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${ofCarrier(R.heldOrders, carrierId)}?${new URLSearchParams(query).toString()}`),
    collect: (body: Body) => once('POST', R.collections, body),
    previewCollection: (body: Body) => store.rest('POST', R.collectionPreview, body),
    openBalance: (body: Body) => once('POST', R.openingBalance, body),
    payouts: (query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${R.payouts}?${new URLSearchParams(query).toString()}`),
    undoCollection: (id: string, body: Body = { note: 'counted twice' }) =>
      once('POST', R.collectionUndo.replace(':collectionId', id), body),
    refunds: (query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${R.refunds}?${new URLSearchParams(query).toString()}`),
    enter: (refundId: string, body: Body) => once('POST', of(R.refundEntries, refundId), body),
    compensations: (query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${R.compensations}?${new URLSearchParams(query).toString()}`),
    enterCompensation: (id: string, body: Body) => once('POST', of(R.compensationEntries, id), body),
    expenses: (query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${R.expenses}?${new URLSearchParams(query).toString()}`),
    addExpense: (body: Body) => once('POST', R.expenses, body),
    changeExpense: (id: string, body: Body) => once('PATCH', of(R.expense, id), body),
    stopExpense: (id: string, endsOn: string) => once('POST', of(R.expenseStop, id), { endsOn }),
    expenseEntries: (query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${R.expenseEntries}?${new URLSearchParams(query).toString()}`),
    correctExpense: (entryId: string, body: Body) => once('POST', of(R.expenseCorrection, entryId), body),
    salaries: (month: string, query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${R.salaries}?${new URLSearchParams({ month, ...query }).toString()}`),
    correctSalary: (entryId: string, body: Body) => once('POST', of(R.salaryCorrection, entryId), body),
    costProducts: (query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${R.costProducts}?${new URLSearchParams(query).toString()}`),
    adSpends: (query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${R.adSpend}?${new URLSearchParams(query).toString()}`),
    adsOfProduct: (productId: string) =>
      store.rest('GET', `${R.adsOfProduct}?${new URLSearchParams({ productId }).toString()}`),
    recordAdSpend: (body: Body) => once('POST', R.adSpend, body),
    correctAdSpend: (id: string, body: Body) => once('POST', of(R.adSpendCorrection, id), body),
    rates: (query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${R.exchangeRates}?${new URLSearchParams(query).toString()}`),
    setRate: (body: Body) => once('POST', R.exchangeRates, body),
    moneyMap: () => store.rest('GET', R.moneyMap),
    outlook: (days = '7') => store.rest('GET', `${R.outlook}?${new URLSearchParams({ days }).toString()}`),
    settings: () => store.rest('GET', R.settings),
    tellFixedCosts: (none: unknown) => store.rest('PUT', R.fixedCosts, { none }),
    changeSettings: (body: Body) => once('PUT', R.settings, body),
  };

  const chargesOf = async (carrierId: string): Promise<CarrierChargesView> => {
    const answer = await calls.charges(carrierId);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as CarrierChargesView;
  };
  const made = async (body: Body = {}): Promise<string> => {
    const answer = await calls.create({ name: 'Safe', currency: 'DZD', ...body });
    expect(answer.status, answer.text).toBe(201);
    return (answer.body as WalletView).id;
  };
  const holding = async (amount: number): Promise<string> => {
    const walletId = await made();
    const answer = await calls.record({ kind: 'add-cash', walletId, amount });
    expect(answer.status, answer.text).toBe(201);
    return walletId;
  };
  const listed = async (walletId: string): Promise<WalletView | undefined> =>
    ((await calls.wallets()).body as WalletsView).wallets.find(({ id }) => id === walletId);
  const entriesOf = (walletId: string) =>
    kit.sql<{ id: string; type: string; amount: string; groupId: string | null; note: string | null }>(
      `SELECT id::text, type, amount::text, "groupId"::text, note FROM wallet_transaction
         WHERE "walletId" = $1 ORDER BY "recordedAt", id`,
      [walletId],
    );
  const writtenIn = async ({ businessId }: BusinessFixture): Promise<unknown> => {
    const all = (table: string, order: string) =>
      kit.sql(`SELECT * FROM ${table} WHERE "businessId" = $1 ORDER BY ${order}`, [businessId]);
    return {
      wallets: await all('wallet', 'id'),
      entries: await all('wallet_transaction', '"recordedAt", id'),
      keys: await all('finance_key', 'id'),
      charges: await all('carrier_charge_entry', 'id'),
      collections: await all('carrier_collection', 'id'),
      differences: await all('carrier_collection_difference', 'id'),
      coverage: await all('carrier_collection_order', 'id'),
      refunds: await all('finance_due', 'id'),
      refundEntries: await all('finance_due_entry', 'id'),
      payoutStates: await kit.sql(
        `SELECT id, "payoutState", "endId" FROM cod_order WHERE "businessId" = $1 ORDER BY id`,
        [businessId],
      ),
      settings: await all('finance_settings', 'id'),
      expenses: await all('expense', 'id'),
      expenseAmounts: await all('expense_amount', 'id'),
      expenseChanges: await all('expense_change', 'id'),
      expenseEntries: await all('expense_entry', 'id'),
      adSpends: await all('ad_spend', 'id'),
      rates: await all('exchange_rate', 'id'),
      activity: await all('activity_log', 'id'),
    };
  };

  return {
    ...kit,
    ...calls,
    chargesOf,
    made,
    holding,
    listed,
    entriesOf,
    writtenIn,
    a: () => businesses.a,
    b: () => businesses.b,
    store: () => store,
  };
}
