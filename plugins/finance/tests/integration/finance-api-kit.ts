import { randomUUID } from 'node:crypto';
import { FINANCE_ROUTES as R, type WalletsView, type WalletView } from '@cod/shared';
import { type BusinessFixture, type StoreKit, type StoreRestAnswer, type TwoBusinesses } from '@cod/testing';
import { beforeAll, expect } from 'vitest';
import { financeKit, type RbacUnderTest } from './finance-kit';

type Body = Readonly<Record<string, unknown>>;

export function financeApiKit(snowflakeWorkerId: number, rbac: RbacUnderTest) {
  const kit = financeKit(snowflakeWorkerId, rbac);
  let businesses: TwoBusinesses;
  let store: StoreKit;
  beforeAll(async () => {
    businesses = await kit.twoBusinesses();
    store = kit.storeKit();
  });

  const once = (method: 'POST' | 'PATCH', path: string, body: Body): Promise<StoreRestAnswer> =>
    store.rest(method, path, { idempotencyKey: randomUUID(), ...body });
  const of = (route: string, walletId: string): string => route.replace(':id', walletId);
  const calls = {
    wallets: () => store.rest('GET', R.wallets),
    create: (body: Body) => once('POST', R.wallets, body),
    update: (id: string, body: Body) => once('PATCH', of(R.wallet, id), body),
    setBalance: (id: string, body: Body) => once('POST', of(R.balance, id), body),
    record: (body: Body) => once('POST', R.movements, body),
    move: (body: Body) => once('POST', R.transfers, body),
    ledger: (query: Readonly<Record<string, string>> = {}) =>
      store.rest('GET', `${R.transactions}?${new URLSearchParams(query).toString()}`),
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
      activity: await all('activity_log', 'id'),
    };
  };

  return {
    ...kit,
    ...calls,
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
