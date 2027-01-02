import { CatalogPacksPlugin } from '@cod/plugin-catalog-packs';
import {
  INVENTORY_MOVEMENT_SCHEMA,
  InventoryPlugin,
  MOVEMENT_PLACES_ADD_UP_SQL,
  STORE_FIRST_LOCATION_SQL,
} from '@cod/plugin-inventory';
import { ReturnsPlugin } from '@cod/plugin-returns';
import {
  MemberContexts,
  type MemberRef,
  RequestTenantScope,
  type TenantEntity,
  TenantRepositoryFactory,
  TenantTransaction,
} from '@cod/plugin-tenancy';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import { type TenantScope, toBusinessId } from '@cod/shared';
import {
  type BusinessFixture,
  createTwoBusinesses,
  PLUGIN_TEST_INITIAL_DATA,
  StoreKit,
  type TwoBusinesses,
} from '@cod/testing';
import { type RequestContext, RequestContextService, TransactionalConnection, type VendureConfig } from '@vendure/core';
import type { ObjectType } from 'typeorm';
import { afterAll, beforeAll, expect, vi } from 'vitest';
import { BOOT_TIMEOUT_MS, carriersTestEnvironment } from '../../../carriers/tests/integration/carriers-kit';
import { FINANCE_KEYS, type FinanceKeys } from '../../domain/ports/keys.port';
import { LEDGER, type Ledger } from '../../domain/ports/ledger.port';
import { WALLETS, type Wallets } from '../../domain/ports/wallets.port';
import type { LedgerEntry } from '../../domain/wallets/ledger-types';
import {
  CARRIER_CHARGE_GUARDS_SQL,
  COST_GUARDS_SQL,
  FINANCE_DUE_GUARDS_SQL,
  FinancePlugin,
  WALLET_TRANSACTION_SCHEMA,
  WALLET_TRANSACTION_WALLET_FK_SQL,
} from '../../index';
import { WalletEntity } from '../../infrastructure/wallets/wallet.entity';

export { BOOT_TIMEOUT_MS };

const LOCK_WAIT_TIMEOUT_MS = 30_000;
const SESSIONS_WAITING = `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;

export const A = '7001';
export const B = '7002';

export interface CarrierFees {
  readonly home: number | null;
  readonly desk: number | null;
  readonly isDeleted: boolean;
}

export interface HeldTransaction<T> {
  readonly result: T;
  readonly commit: () => Promise<void>;
  readonly rollBack: () => Promise<void>;
}

export const financeTestEnvironment = (
  snowflakeWorkerId: number,
  after: NonNullable<VendureConfig['plugins']> = [],
): ReturnType<typeof carriersTestEnvironment> =>
  carriersTestEnvironment(snowflakeWorkerId, {
    after: [TrackingPlugin, ReturnsPlugin, CatalogPacksPlugin, InventoryPlugin, FinancePlugin, ...after],
    partitionedSchemas: [PARCEL_EVENT_SCHEMA, INVENTORY_MOVEMENT_SCHEMA, WALLET_TRANSACTION_SCHEMA],
  });

export function financeKit(snowflakeWorkerId: number, after?: VendureConfig['plugins']) {
  const { server, adminClient } = financeTestEnvironment(snowflakeWorkerId, after);
  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    const { rawConnection } = server.app.get(TransactionalConnection);
    for (const statement of [
      WALLET_TRANSACTION_WALLET_FK_SQL,
      ...CARRIER_CHARGE_GUARDS_SQL,
      ...FINANCE_DUE_GUARDS_SQL,
      ...COST_GUARDS_SQL,
      ...STORE_FIRST_LOCATION_SQL,
      ...MOVEMENT_PLACES_ADD_UP_SQL,
    ]) {
      await rawConnection.query(statement);
    }
  }, BOOT_TIMEOUT_MS);
  afterAll(async () => {
    await server.destroy();
  });

  let nextId = 1_000;
  const newId = (): string => String((nextId += 1));
  const app = () => server.app;
  const twoBusinesses = () => createTwoBusinesses(adminClient);
  const storeKit = () => new StoreKit(server.app, adminClient);
  const wallets = () => server.app.get<Wallets>(WALLETS);
  const ledger = () => server.app.get<Ledger>(LEDGER);
  const keys = () => server.app.get<FinanceKeys>(FINANCE_KEYS);
  const rowsOf = <T extends TenantEntity>(entity: ObjectType<T>) => server.app.get(TenantRepositoryFactory).for(entity);
  const sql = <T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    server.app.get(TransactionalConnection).rawConnection.query<T[]>(statement, [...parameters]);

  const owners = new Map<string, MemberRef>();
  const ownerOf = async ({ businessId, owner, stores }: BusinessFixture): Promise<MemberRef> => {
    const [row] = await sql<{ userId: string; channelId: string }>(
      `SELECT administrator."userId"::text AS "userId", store."channelId"::text AS "channelId"
         FROM administrator, store WHERE administrator."emailAddress" = $1 AND store.id = $2`,
      [owner.email, stores[0].id],
    );
    if (row === undefined) throw new Error(`business ${businessId} has no owner`);
    return { businessId: toBusinessId(businessId), ...row };
  };
  const actingAsOwners = async (): Promise<TwoBusinesses> => {
    const businesses = await twoBusinesses();
    for (const business of [businesses.a, businesses.b]) owners.set(business.businessId, await ownerOf(business));
    return businesses;
  };
  const contextIn = async (businessId: string): Promise<RequestContext> => {
    const owner = owners.get(businessId);
    if (owner === undefined) return server.app.get(RequestContextService).create({ apiType: 'admin' });
    const ctx = await server.app.get(MemberContexts).of(owner);
    if (ctx === undefined) throw new Error(`the owner of business ${businessId} may not act in it`);
    return ctx;
  };

  const scopeOf = async (businessId: string): Promise<TenantScope> => {
    const ctx = await contextIn(businessId);
    return new RequestTenantScope(ctx, toBusinessId(businessId));
  };

  const inTransaction = async <T>(businessId: string, work: (tx: TenantScope) => Promise<T>): Promise<T> => {
    const ctx = await contextIn(businessId);
    const scope = { businessId: toBusinessId(businessId) };
    return server.app
      .get(TenantTransaction)
      .run(ctx, scope, (tx) => work(new RequestTenantScope(tx, scope.businessId)));
  };

  const makeWallet = async (businessId: string, values: Partial<WalletEntity> = {}): Promise<string> => {
    const id = newId();
    const plain = { id, name: null, currency: 'DZD', isDefault: false, createdAt: new Date() } as const;
    await rowsOf(WalletEntity).insert(await scopeOf(businessId), { ...plain, ...values });
    return id;
  };

  const post = (businessId: string, walletId: string, change: Partial<LedgerEntry> = {}): Promise<string> =>
    inTransaction(businessId, (tx) =>
      ledger().postToOpenWallet(tx, {
        walletId,
        type: 'add-cash',
        amount: 10_000,
        currency: 'DZD',
        occurredAt: new Date(),
        ...change,
      }),
    );

  const makeCarrier = async (businessId: string, account: Partial<CarrierFees> = {}): Promise<string> => {
    const id = newId();
    const { home = null, desk = null, isDeleted = false } = account;
    await sql(
      `INSERT INTO carrier_account ("businessId", id, system, name, status, "autoValidate", "writeOpeningNote",
           "openingAllowed", "returnFeeHome", "returnFeeDesk", config, "webhookKey", "createdAt", "updatedAt", "deletedAt")
         VALUES ($1, $2, 'fake', 'Courier', 'active', false, false, true, $3, $4, '{}', $5, now(), now(), $6)`,
      [businessId, id, home, desk, `finance-${id}`, isDeleted ? new Date() : null],
    );
    return id;
  };

  return {
    app,
    makeCarrier,
    twoBusinesses,
    actingAsOwners,
    storeKit,
    newId,
    wallets,
    ledger,
    keys,
    rowsOf,
    sql,
    scopeOf,
    inTransaction,
    makeWallet,
    post,
  };
}

export type FinanceKit = ReturnType<typeof financeKit>;

export async function heldTransaction<T>(
  { inTransaction }: Pick<FinanceKit, 'inTransaction'>,
  businessId: string,
  work: (tx: TenantScope) => Promise<T>,
): Promise<HeldTransaction<T>> {
  let commit = (): void => undefined;
  let rollBack = (): void => undefined;
  const ended = new Promise<void>((resolve, reject) => {
    commit = resolve;
    rollBack = () => {
      reject(new Error('rolled back'));
    };
  });
  let transaction: Promise<void> = Promise.resolve();
  const result = await new Promise<T>((resolve, reject) => {
    transaction = inTransaction(businessId, async (tx) => {
      resolve(await work(tx));
      await ended;
    });
    transaction.catch(reject);
  });
  return {
    result,
    commit: async () => {
      commit();
      await transaction;
    },
    rollBack: async () => {
      rollBack();
      await expect(transaction).rejects.toThrow('rolled back');
    },
  };
}

export const untilWaiting = ({ sql }: Pick<FinanceKit, 'sql'>, sessions = 1): Promise<void> =>
  vi.waitFor(
    async () => {
      expect(await sql(SESSIONS_WAITING)).toHaveLength(sessions);
    },
    { timeout: LOCK_WAIT_TIMEOUT_MS },
  );
