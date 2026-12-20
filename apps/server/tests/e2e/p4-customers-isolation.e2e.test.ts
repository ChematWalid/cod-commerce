import type { CustomerListPage } from '@cod/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  codeOf,
  type CustomerRow,
  customerOnce,
  customerRowOf,
  customersCall,
  e164Of,
  placeOn,
} from '../isolation/customers-world';
import type { Caller } from '../isolation/http';
import { type SpamBusiness, spamSuite, storeLimitedMember } from '../isolation/spam-world';
import { CUSTOMERS_TABLES, tenantRowCounts } from '../isolation/tenant-tables';
import { E2E_PORTS } from './support/ports';

const BOOT_TIMEOUT_MS = 300_000;
/** Ordered in A's first store and in B: the same buyer number in two businesses. */
const SHARED = '0661203041';
/** Ordered in A's second store only. */
const SECOND_STORE = '0661203042';
/** Ordered in B only. */
const B_ONLY = '0661203043';

const itemsOf = (body: unknown): CustomerListPage['items'] => (body as CustomerListPage).items;

/**
 * The customers isolation rows (P4.S7 Task 10, D4703, D4704): a customer is one business's buyer; another business's
 * customer id is 404 on every endpoint; a viewer reaches only buyers who ordered in its stores, masked without
 * `orders.spam.view-phone`; writes need `.manage`, and a block also spam's ban authority.
 */
describe('P4 customers isolation', () => {
  const world = spamSuite('p4-customers-isolation', E2E_PORTS.p4CustomersIsolation);
  let a: SpamBusiness;
  let b: SpamBusiness;
  const rows: Record<'aShared' | 'bShared' | 'aSecond' | 'bOnly', CustomerRow> = {} as never;
  let viewer: Caller;
  let manager: Caller;
  let outsider: Caller;
  const get = (caller: Caller, path: string) => customersCall(world, caller, a, { method: 'GET', path });

  beforeAll(async () => {
    ({ a, b } = await world.init());
    await placeOn(world, a.stores[0], SHARED);
    await placeOn(world, b.stores[0], SHARED);
    await placeOn(world, a.stores[1], SECOND_STORE);
    await placeOn(world, b.stores[1], B_ONLY);
    const placed = (row: CustomerRow): boolean => row.ordersCount === 1;
    rows.aShared = await customerOnce(world, a, e164Of(SHARED), placed);
    rows.bShared = await customerOnce(world, b, e164Of(SHARED), placed);
    rows.aSecond = await customerOnce(world, a, e164Of(SECOND_STORE), placed);
    rows.bOnly = await customerOnce(world, b, e164Of(B_ONLY), placed);
    const firstStore = a.stores[0];
    viewer = await storeLimitedMember(world, a, firstStore, ['orders.view', 'orders.customers.view']);
    manager = await storeLimitedMember(world, a, firstStore, ['orders.customers.view', 'orders.customers.manage']);
    outsider = await storeLimitedMember(world, a, firstStore, ['orders.view']);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await world.destroy();
  });

  it('keeps the same phone in A and B as two customers, each counted under its own business', async () => {
    // Act
    const counts = await tenantRowCounts({ query: world.sql }, [a.businessId, b.businessId], CUSTOMERS_TABLES);
    const listA = await get(a.owner, '/customers');

    // Assert
    expect(rows.aShared.id).not.toBe(rows.bShared.id);
    expect(rows.aShared.storeIds).toEqual([a.stores[0].storeId]);
    expect(rows.bShared.storeIds).toEqual([b.stores[0].storeId]);
    expect(counts['cod_customer']).toEqual({ a: 2, b: 2 });
    expect(
      itemsOf(listA.body)
        .map((item) => item.id)
        .sort(),
    ).toEqual([rows.aShared.id, rows.aSecond.id].sort());
  });

  it("answers 404 for B's customer id on every endpoint from A, and never lists or exports B's buyer", async () => {
    // Arrange
    const path = `/customers/${rows.bShared.id}`;
    const call = (method: 'GET' | 'PATCH' | 'POST', to: string, body?: unknown) =>
      customersCall(world, a.owner, a, { method, path: to, body });

    // Act
    const answers = [
      await call('GET', path),
      await call('PATCH', path, { internalNote: 'not yours' }),
      await call('POST', `${path}/block`, { reason: 'other' }),
      await call('POST', `${path}/unblock`, {}),
    ];
    const search = await customersCall(world, a.owner, a, {
      method: 'POST',
      path: '/customers/search',
      body: { search: B_ONLY },
    });
    const exported = await get(a.owner, '/customers/export');

    // Assert
    expect(answers.map((answer) => [answer.status, codeOf(answer)])).toEqual(
      Array.from({ length: 4 }, () => [404, 'customers.not-found']),
    );
    expect(itemsOf(search.body)).toEqual([]);
    expect(exported.status).toBe(200);
    expect(String(exported.body)).toContain(e164Of(SHARED));
    expect(String(exported.body)).not.toContain(e164Of(B_ONLY));
    expect(await customerRowOf(world, b, e164Of(SHARED))).toMatchObject({ isBanned: false, ordersCount: 1 });
    const [note] = await world.sql<{ internalNote: string }>('SELECT "internalNote" FROM cod_customer WHERE id = $1', [
      rows.bShared.id,
    ]);
    expect(note?.internalNote).toBe('');
  });

  it('shows a one-store viewer only the buyers who ordered in its store (D4703)', async () => {
    // Act
    const list = await get(viewer, '/customers');
    const ownDetail = await get(viewer, `/customers/${rows.aShared.id}`);
    const otherDetail = await get(viewer, `/customers/${rows.aSecond.id}`);
    const exported = await get(viewer, '/customers/export');

    // Assert
    expect(itemsOf(list.body).map((item) => item.id)).toEqual([rows.aShared.id]);
    expect(ownDetail.status).toBe(200);
    expect([otherDetail.status, codeOf(otherDetail)]).toEqual([404, 'customers.not-found']);
    expect(String(exported.body).trim().split(/\r?\n/u)).toHaveLength(2);
  });

  it('masks phones for a viewer without view-phone: no phone search, masked list, detail and export', async () => {
    // Act
    const search = await customersCall(world, viewer, a, {
      method: 'POST',
      path: '/customers/search',
      body: { search: SHARED },
    });
    const list = await get(viewer, '/customers');
    const detail = await get(viewer, `/customers/${rows.aShared.id}`);
    const exported = await get(viewer, '/customers/export');
    const nationalDigits = SHARED.slice(1);

    // Assert
    expect([search.status, codeOf(search)]).toEqual([403, 'customers.phone-search-forbidden']);
    expect(itemsOf(list.body)[0]?.phone).toBe(`${SHARED.slice(0, 4)} •• •• ${SHARED.slice(-2)}`);
    for (const text of [JSON.stringify(list.body), JSON.stringify(detail.body), String(exported.body)]) {
      expect(text).not.toContain(nationalDigits);
    }
    expect(JSON.stringify(detail.body)).not.toContain('wa.me');
  });

  it('refuses writes without .manage, a block without spam authority, and reads without the view key', async () => {
    // Arrange
    const path = `/customers/${rows.aShared.id}`;
    const as = (caller: Caller, method: 'GET' | 'PATCH' | 'POST', to: string, body?: unknown) =>
      customersCall(world, caller, a, { method, path: to, body });

    // Act
    const viewerNote = await as(viewer, 'PATCH', path, { internalNote: 'viewer' });
    const viewerBlock = await as(viewer, 'POST', `${path}/block`, { reason: 'other' });
    const managerNote = await as(manager, 'PATCH', path, { internalNote: 'checked by phone' });
    const managerBlock = await as(manager, 'POST', `${path}/block`, { reason: 'other' });
    const managerUnblock = await as(manager, 'POST', `${path}/unblock`, {});
    const outsiderList = await as(outsider, 'GET', '/customers');
    const outsiderDetail = await as(outsider, 'GET', path);

    // Assert
    expect([viewerNote.status, viewerBlock.status]).toEqual([403, 403]);
    expect(managerNote.status).toBe(200);
    expect([managerBlock.status, codeOf(managerBlock)]).toEqual([403, 'customers.forbidden']);
    expect([managerUnblock.status, codeOf(managerUnblock)]).toEqual([403, 'customers.forbidden']);
    expect([outsiderList.status, outsiderDetail.status]).toEqual([403, 403]);
    expect(await world.sql('SELECT id FROM spam_block WHERE "businessId" = $1', [a.businessId])).toEqual([]);
  });
});
