import { RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import { spreadsheetFormats } from '@cod/plugin-catalog-import';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import {
  ACTIVITY_ACTIONS,
  CUSTOMERS_EXPORT_TRUNCATED_HEADER,
  IMPORT_CONTENT_TYPE_OF_FORMAT,
  type ImportFormat,
  toBusinessId,
} from '@cod/shared';
import { RequestContextService } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { BuyerStandings } from '../../application/buyer-standings.service';
import { customersSuite } from './customers-api-kit';

const suite = customersSuite(953, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });

const SHARED_PHONE = '+213555123411';
const S2_PHONE = '+213661000202';
const BANNED_PHONE = '+213771000303';

interface Item {
  readonly id: string;
  readonly phone: string;
  readonly name: string | null;
}

const itemsOf = (body: unknown): Item[] => (body as { items: Item[] }).items;
const codeOf = (body: unknown): unknown => (body as { code?: unknown }).code;
const READ_LIMITS = { maxRows: 100, deadlineAt: Number.MAX_SAFE_INTEGER, now: () => Date.now() };

/** The cells of an export file, read back with the same format's reader. */
async function sheetOf(bytes: Uint8Array, format: ImportFormat): Promise<string[][]> {
  const read = await spreadsheetFormats().get(format).reader.read(bytes, READ_LIMITS);
  return read.rows.map((row) => [...row.cells]);
}

/** The list and export (P4.S7 Task 5): reach, masking, filters and two businesses. */
describe('GET /customers and /customers/export (D4703, D4708, D4710)', () => {
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    const { a, b } = suite.fixtures;
    const [s1, s2] = a.stores;
    ids['shared'] = await suite.kit.plant({
      business: a,
      stores: [s1],
      phone: SHARED_PHONE,
      columns: { ordersCount: 3, spent: 9000, name: '=cmd()' },
    });
    ids['s2'] = await suite.kit.plant({ business: a, stores: [s2], phone: S2_PHONE, columns: { spent: 100 } });
    ids['banned'] = await suite.kit.plant({
      business: a,
      stores: [s1, s2],
      phone: BANNED_PHONE,
      columns: { isBanned: true, banReason: 'abusive', returnedCount: 1 },
    });
    ids['theirs'] = await suite.kit.plant({ business: b, stores: [b.stores[0]], phone: SHARED_PHONE });
  });

  it("answers the owner its business's customers with full phones, never the other business's", async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);

    // Act
    const answer = await suite.kit.rest('GET', '/customers?sort=spent&order=desc');

    // Assert
    expect(answer.status).toBe(200);
    expect(itemsOf(answer.body).map((item) => item.id)).toEqual([ids['shared'], ids['s2'], ids['banned']]);
    expect(itemsOf(answer.body)[0]?.phone).toBe(SHARED_PHONE);
    expect(answer.body).toMatchObject({ total: 3, page: 1 });
  });

  it('limits a one-store viewer to the customers of that store, phones masked, and refuses its phone search', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.signInAsMember(a, ['orders.customers.view'], [a.stores[1]]);

    // Act
    const list = await suite.kit.rest('GET', '/customers?sort=spent&order=desc');
    const search = await suite.kit.rest('POST', '/customers/search', { search: '0661' });
    const otherStore = await suite.kit.rest('GET', `/customers?storeId=${a.stores[0].id}`);

    // Assert
    expect(itemsOf(list.body).map((item) => [item.id, item.phone])).toEqual([
      [ids['s2'], '0661 •• •• 02'],
      [ids['banned'], '0771 •• •• 03'],
    ]);
    expect([search.status, codeOf(search.body)]).toEqual([403, 'customers.phone-search-forbidden']);
    expect([otherStore.status, codeOf(otherStore.body)]).toEqual([403, 'customers.forbidden']);
  });

  it('refuses a member without orders.customers.view, and a malformed query with its fields', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.signInAsMember(a, ['orders.view']);

    // Act
    const denied = await suite.kit.rest('GET', '/customers');
    await suite.kit.asOwner(a);
    const malformed = await suite.kit.rest('GET', '/customers?ordersMin=5&ordersMax=1&color=red');
    const huge = await suite.kit.rest('GET', '/customers?ordersMin=9007199254740991');
    const deep = await suite.kit.rest('GET', '/customers?page=1000000');
    const deepOrders = await suite.kit.rest('GET', `/customers/${ids['shared'] ?? ''}?ordersPage=1000000`);

    // Assert
    expect(denied.status).toBe(403);
    expect([malformed.status, codeOf(malformed.body)]).toEqual([400, 'customers.invalid-input']);
    expect([huge, deep, deepOrders].map((answer) => [answer.status, codeOf(answer.body)])).toEqual([
      [400, 'customers.invalid-input'],
      [400, 'customers.invalid-input'],
      [400, 'customers.invalid-input'],
    ]);
  });

  it('filters by tab, store, status and search', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.asOwner(a);
    const idsOf = async (query: string) =>
      itemsOf((await suite.kit.rest('GET', `/customers?${query}`)).body).map((item) => item.id);
    const idsBySearch = async (search: string) =>
      itemsOf((await suite.kit.rest('POST', '/customers/search', { search })).body).map((item) => item.id);

    // Act
    const tabs = [await idsOf('view=blocked'), await idsOf('view=repeat'), await idsOf('view=returned')];
    const byStore = await idsOf(`storeId=${a.stores[1].id}&sort=name&order=asc`);
    const byPhone = await idsBySearch('0661');
    const byName = await idsOf('search=cmd');

    // Assert
    expect(tabs).toEqual([[ids['banned']], [ids['shared']], [ids['banned']]]);
    expect(byStore.sort()).toEqual([ids['s2'], ids['banned']].sort());
    expect([byPhone, byName]).toEqual([[ids['s2']], [ids['shared']]]);
  });

  it('keeps a phone search out of the URL: 400 on GET, answered from the body of POST, one business only', async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    await suite.kit.asOwner(a);
    const post = (search: string) => suite.kit.rest('POST', '/customers/search', { search, page: 1 });

    // Act
    const inUrl = await suite.kit.rest('GET', `/customers?search=${SHARED_PHONE.slice(1)}`);
    const exportInUrl = await suite.kit.restRaw('GET', '/customers/export?search=0555');
    const asA = await post(SHARED_PHONE);
    await suite.kit.asOwner(b);
    const asB = await post(SHARED_PHONE);
    const malformed = await suite.kit.rest('POST', '/customers/search', { color: 'red' });

    // Assert
    expect([inUrl.status, codeOf(inUrl.body)]).toEqual([400, 'customers.phone-search-in-query']);
    expect(exportInUrl.status).toBe(400);
    expect(itemsOf(asA.body).map((item) => item.id)).toEqual([ids['shared']]);
    expect(itemsOf(asB.body).map((item) => item.id)).toEqual([ids['theirs']]);
    expect([malformed.status, codeOf(malformed.body)]).toEqual([400, 'customers.invalid-input']);
  });

  it('hides the ban standing and refuses the Blocked tab without spam view or ban authority everywhere (D4718)', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.signInAsMember(a, ['orders.customers.view', 'orders.spam.view'], [a.stores[0]]);

    // Act
    const page = await suite.kit.rest('GET', '/customers');
    const blocked = await suite.kit.rest('GET', '/customers?view=blocked');
    await suite.kit.signInAsMember(a, ['orders.customers.view', 'orders.spam.view']);
    const viewer = await suite.kit.rest('GET', '/customers?view=blocked');

    // Assert
    expect(itemsOf(page.body).every((item) => !('isBanned' in item))).toBe(true);
    expect(page.body).toMatchObject({ standingVisible: false });
    expect([blocked.status, codeOf(blocked.body)]).toEqual([403, 'customers.standing-forbidden']);
    expect(itemsOf(viewer.body).map((item) => item.id)).toEqual([ids['banned']]);
  });

  it('exports the same filter as CSV, masked and guarded, and records the count only', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.signInAsMember(a, ['orders.customers.view']);

    // Act
    const answer = await suite.kit.restRaw('GET', '/customers/export?view=repeat');
    const text = new TextDecoder().decode(answer.bytes);
    const rows = await suite.kit.activityOf(a, ACTIVITY_ACTIONS.CUSTOMERS_EXPORTED);

    // Assert
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toContain('text/csv');
    expect(answer.headers.get(CUSTOMERS_EXPORT_TRUNCATED_HEADER)).toBe('false');
    expect(text.split('\r\n').filter((line) => line !== '')).toHaveLength(2);
    expect(text).toContain(`'=cmd()`);
    expect(text).toContain('0555 •• •• 11');
    expect(text).not.toContain(SHARED_PHONE);
    expect(rows[0]?.diff).toEqual({ rowCount: 1, truncated: false });
  });

  it('exports a phone search from the body of POST, its own business only, and refuses a masked viewer', async () => {
    // Arrange
    const { a } = suite.fixtures;
    const body = (search: string) => new TextEncoder().encode(JSON.stringify({ search }));
    await suite.kit.asOwner(a);

    // Act
    const owner = await suite.kit.restRaw('POST', '/customers/export', body(SHARED_PHONE));
    await suite.kit.signInAsMember(a, ['orders.customers.view']);
    const masked = await suite.kit.restRaw('POST', '/customers/export', body(SHARED_PHONE));

    // Assert
    const lines = new TextDecoder()
      .decode(owner.bytes)
      .split('\r\n')
      .filter((line) => line !== '');
    expect(owner.status).toBe(200);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain(SHARED_PHONE);
    expect(masked.status).toBe(403);
  });

  it('exports the same filter as xlsx that opens, masked and guarded', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.signInAsMember(a, ['orders.customers.view']);

    // Act
    const answer = await suite.kit.restRaw('GET', '/customers/export?view=repeat&format=xlsx');
    const [header, row, ...rest] = await sheetOf(answer.bytes, 'xlsx');

    // Assert
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toContain(IMPORT_CONTENT_TYPE_OF_FORMAT.xlsx);
    expect(answer.headers.get('content-disposition')).toContain('customers.xlsx');
    expect(answer.headers.get(CUSTOMERS_EXPORT_TRUNCATED_HEADER)).toBe('false');
    expect(header?.slice(0, 2)).toEqual(['name', 'phone']);
    expect(row?.slice(0, 2)).toEqual([`'=cmd()`, '0555 •• •• 11']);
    expect(row?.[4]).toBe('3');
    expect(rest).toEqual([]);
  });

  it('refuses an unknown export format', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);

    // Act
    const answer = await suite.kit.restRaw('GET', '/customers/export?format=pdf');

    // Assert
    expect(answer.status).toBe(400);
  });

  it.each(['csv', 'xlsx'] as const)("never exports the other business's customers as %s", async (format) => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.b);

    // Act
    const answer = await suite.kit.restRaw('GET', `/customers/export?format=${format}`);
    const rows = await sheetOf(answer.bytes, format);

    // Assert
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain('cmd');
  });

  it("answers a phone's standing in its own business only (BuyerStandings, D4706)", async () => {
    // Arrange
    const ctx = await suite.kit.app.get(RequestContextService).create({ apiType: 'admin' });
    const scopeOf = (businessId: string) => new RequestTenantScope(ctx, toBusinessId(businessId));
    const standings = suite.kit.app.get(BuyerStandings);

    // Act
    const inA = await standings.byPhones(scopeOf(suite.fixtures.a.businessId), [BANNED_PHONE, SHARED_PHONE]);
    const inB = await standings.byPhones(scopeOf(suite.fixtures.b.businessId), [BANNED_PHONE]);

    // Assert
    expect([...inA.values()].map(({ isBanned, banReason }) => ({ isBanned, banReason }))).toEqual([
      { isBanned: true, banReason: 'abusive' },
      { isBanned: false, banReason: null },
    ]);
    expect(inB.get(BANNED_PHONE)).toMatchObject({ isBanned: false, banReason: null, customerId: null });
  });

  // Last in the file: it spends the address's whole export budget (`customers-export-ip`, D4721).
  it('answers 429 once the address spent its export budget', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);
    const capacity = RATE_LIMIT_POLICIES['customers-export-ip'].capacity;
    const statuses: number[] = [];

    // Act
    for (let sent = 0; sent <= capacity; sent += 1) {
      statuses.push((await suite.kit.restRaw('GET', '/customers/export')).status);
    }

    // Assert
    expect(statuses.at(-1)).toBe(429);
    expect(statuses.filter((status) => status === 200).length).toBeLessThanOrEqual(capacity);
  });
});
