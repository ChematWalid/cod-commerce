import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { beforeAll, describe, expect, it } from 'vitest';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(991, 'test-order-list-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

const PAGE_FIELDS =
  'items { id status } pageInfo { startCursor endCursor hasNextPage hasPreviousPage } totalCount { tab count capped }';
const LIST = `query ($query: JSON) { codOrderList(query: $query) { ${PAGE_FIELDS} } }`;
const COUNTS = 'query ($query: JSON) { codOrderCounts(query: $query) { tab count capped } }';

interface TabCount {
  readonly tab: string;
  readonly count: number;
  readonly capped: boolean;
}

const get = (path: string): Promise<RestAnswer> => kit.http().rest('GET', path);
const idsOf = (answer: RestAnswer): unknown[] =>
  (fieldsOf(answer)['items'] as { id: unknown }[]).map((item) => item.id);
const tabOf = (counts: unknown, tab: string): TabCount | undefined =>
  (counts as TabCount[]).find((entry) => entry.tab === tab);

describe('the orders list and counts API (P4.S2 Task 6)', () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];
  // The word search's operator: a migration creates it, `synchronize` does not.
  beforeAll(async () => {
    await kit.http().sql('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  });

  it('answers the same page over REST and GraphQL, with the tab count as the total of an unfiltered tab', async () => {
    // Arrange
    await kit.place(store());
    await kit.place(store());
    await kit.http().asOwner(a());

    // Act
    const rest = await get('/orders?tab=to-confirm&limit=1');
    const graphql = await kit.gql(LIST, { query: { tab: 'to-confirm', limit: 1 } });
    const counts = await get('/orders/counts');

    // Assert
    const page = fieldsOf(rest);
    const items = (page['items'] as { id: unknown; status: unknown }[]).map(({ id, status }) => ({ id, status }));
    expect(rest.status).toBe(200);
    expect(graphql.data?.['codOrderList']).toEqual({
      items,
      pageInfo: page['pageInfo'],
      totalCount: page['totalCount'],
    });
    expect(idsOf(rest)).toHaveLength(1);
    expect(fieldsOf(rest)['pageInfo']).toMatchObject({ hasNextPage: true, hasPreviousPage: false });
    expect(counts.status).toBe(200);
    expect(fieldsOf(rest)['totalCount']).toEqual(tabOf(counts.body, 'to-confirm'));
    expect(tabOf(counts.body, 'to-confirm')?.count).toBeGreaterThanOrEqual(2);
  });

  it('gives a filtered list no total', async () => {
    // Arrange
    await kit.place(store());
    await kit.http().asOwner(a());

    // Act
    const answer = await get('/orders?tab=to-confirm&hasDiscount=false');

    // Assert
    expect(answer.status).toBe(200);
    expect(fieldsOf(answer)['totalCount']).toBeNull();
    expect(idsOf(answer).length).toBeGreaterThan(0);
  });

  it("finds an order by words of its search text, in the caller's business only (#516)", async () => {
    // Arrange
    const named = await kit.place(store());
    await kit.place(store());
    await kit.http().sql(`UPDATE cod_order SET "searchText" = 'zineb hamdi' WHERE id = $1`, [named.codOrderId]);

    // Act
    await kit.http().asOwner(a());
    const own = await get('/orders?q=Zineb%20Hamdi');
    await kit.http().asOwner(suite.fixtures.b);
    const foreign = await get('/orders?q=Zineb%20Hamdi');

    // Assert
    expect([own.status, idsOf(own)]).toEqual([200, [named.codOrderId]]);
    expect([foreign.status, idsOf(foreign)]).toEqual([200, []]);
  });

  it('refuses a caller without orders.view on both surfaces', async () => {
    // Arrange
    await kit.http().asMember(a(), ['orders.confirm']);

    // Act
    const answers = [await get('/orders'), await get('/orders/counts')];
    const graphql = [await kit.gql(LIST, {}), await kit.gql(COUNTS, {})];

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual([403, 403]);
    expect(graphql.map((outcome) => outcome.code)).toEqual(['FORBIDDEN', 'FORBIDDEN']);
  });

  it('lists and counts only the assigned orders of an agent without orders.view-all', async () => {
    // Arrange
    const [unassigned, assigned] = [await kit.place(store()), await kit.place(store())];
    const agentId = await kit.http().asMember(a(), ['orders.view']);
    await kit.http().sql('UPDATE cod_order SET "assigneeId" = $1 WHERE id = $2', [agentId, assigned.codOrderId]);

    // Act
    const list = await get('/orders');
    const counts = await get('/orders/counts');

    // Assert
    expect(idsOf(list)).toEqual([assigned.codOrderId]);
    expect(idsOf(list)).not.toContain(unassigned.codOrderId);
    expect(tabOf(counts.body, 'to-confirm')).toEqual({ tab: 'to-confirm', count: 1, capped: false });
    expect(tabOf(counts.body, 'all')).toEqual({ tab: 'all', count: 1, capped: false });
  });

  it("refuses another business's store, on the list and the counts, over REST and GraphQL", async () => {
    // Arrange
    const foreign = suite.fixtures.b.stores[0].id;
    await kit.http().asOwner(a());

    // Act
    const answers = [await get(`/orders?storeIds=${foreign}`), await get(`/orders/counts?storeIds=${foreign}`)];
    const graphql = await kit.gql(LIST, { query: { storeIds: [foreign] } });

    // Assert
    expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [403, 'order-ops.list-store-refused'],
      [403, 'order-ops.list-store-refused'],
    ]);
    expect(graphql.code).toBe('order-ops.list-store-refused');
  });

  it('answers 400 for a cursor the list never issued and for a query the schema refuses', async () => {
    // Arrange
    await kit.http().asOwner(a());

    // Act
    const cursor = await get('/orders?after=not-a-cursor');
    const query = await get('/orders?limit=0');

    // Assert
    expect([cursor.status, fieldsOf(cursor)['code']]).toEqual([400, 'order-ops.list-cursor-invalid']);
    expect([query.status, fieldsOf(query)['code']]).toEqual([400, 'order-ops.invalid-input']);
  });
});
