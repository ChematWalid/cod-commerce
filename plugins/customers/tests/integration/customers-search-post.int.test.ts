import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { beforeAll, describe, expect, it } from 'vitest';
import { customersSuite } from './customers-api-kit';

const suite = customersSuite(956, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });

const SHARED_PHONE = '+213555123411';
const JSON_HEADERS = { 'content-type': 'application/json' };
const TEXT_HEADERS = { 'content-type': 'text/plain' };

interface Item {
  readonly id: string;
}

const itemsOf = (body: unknown): Item[] => (body as { items: Item[] }).items;
const codeOf = (body: unknown): unknown => (body as { code?: unknown }).code;

/** The phone search in a POST body (#527): never in the URL, JSON only, one business only. */
describe('POST /customers/search and /customers/export', () => {
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    const { a, b } = suite.fixtures;
    ids['shared'] = await suite.kit.plant({
      business: a,
      stores: [a.stores[0]],
      phone: SHARED_PHONE,
      columns: { name: 'Sara' },
    });
    ids['theirs'] = await suite.kit.plant({ business: b, stores: [b.stores[0]], phone: SHARED_PHONE });
  });

  it('keeps a phone search out of the URL: 400 on GET, answered from the body of POST, one business only', async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    await suite.kit.asOwner(a);
    const post = (search: string) => suite.kit.rest('POST', '/customers/search', { search, page: 1 });

    // Act
    const inUrl = await suite.kit.rest('GET', `/customers?search=${SHARED_PHONE.slice(1)}`);
    const exportInUrl = await suite.kit.restRaw('GET', '/customers/export?search=0555');
    const nameWithDigit = await suite.kit.rest('GET', '/customers?search=Store%202');
    const empty = new TextEncoder().encode('{}');
    const notJson = await suite.kit.restRaw('POST', '/customers/search', empty, TEXT_HEADERS);
    const notJsonExport = await suite.kit.restRaw('POST', '/customers/export', empty, TEXT_HEADERS);
    const asA = await post(SHARED_PHONE);
    await suite.kit.asOwner(b);
    const asB = await post(SHARED_PHONE);
    const malformed = await suite.kit.rest('POST', '/customers/search', { color: 'red' });

    // Assert
    expect([inUrl.status, codeOf(inUrl.body)]).toEqual([400, 'customers.phone-search-in-query']);
    expect(exportInUrl.status).toBe(400);
    expect([nameWithDigit.status, itemsOf(nameWithDigit.body)]).toEqual([200, []]);
    expect([notJson.status, notJsonExport.status]).toEqual([415, 415]);
    expect(itemsOf(asA.body).map((item) => item.id)).toEqual([ids['shared']]);
    expect(itemsOf(asB.body).map((item) => item.id)).toEqual([ids['theirs']]);
    expect([malformed.status, codeOf(malformed.body)]).toEqual([400, 'customers.invalid-input']);
  });

  it('exports a phone search from the body of POST, its own business only, and refuses a masked viewer', async () => {
    // Arrange
    const { a } = suite.fixtures;
    const body = (search: string) => new TextEncoder().encode(JSON.stringify({ search }));
    await suite.kit.asOwner(a);

    // Act
    const owner = await suite.kit.restRaw('POST', '/customers/export', body(SHARED_PHONE), JSON_HEADERS);
    await suite.kit.signInAsMember(a, ['orders.customers.view']);
    const masked = await suite.kit.restRaw('POST', '/customers/export', body(SHARED_PHONE), JSON_HEADERS);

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
});
