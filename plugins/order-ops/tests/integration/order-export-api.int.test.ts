import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ACTIVITY_ACTIONS, ORDER_EXPORT_DOWNLOAD_TTL_SECONDS, ORDER_EXPORT_MAX_ROWS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { copiesOf, fileRowsOf, keyOf } from './order-export-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(995, 'test-order-export-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

const START = `mutation ($input: JSON!) {
  startCodOrderExport(input: $input) { id status format rowCount downloadUrl errorCode }
}`;
const VIEW_ALL = ['orders.view', 'orders.view-all'] as const;

const STATUS = 'query ($id: String!) { codOrderExport(id: $id) { id status rowCount downloadUrl errorCode } }';
/** Copies of one order beyond the 500 a request writes, so the export runs as a job. */
const QUEUED_COPIES = 600;
const SLOW_TEST_MS = 300_000;
const POLL_MS = 500;
const POLL_DEADLINE_MS = 240_000;

const exportOf = (body: Record<string, unknown>): Promise<RestAnswer> => kit.http().rest('POST', '/orders/export', body);

/** The export `id` once the worker ended it (`done` or `failed`), polled as the dashboard does. */
async function settled(id: string): Promise<Record<string, unknown>> {
  const deadline = Date.now() + POLL_DEADLINE_MS;
  for (;;) {
    const view = fieldsOf(await kit.http().rest('GET', `/orders/exports/${id}`));
    if (view['status'] === 'done' || view['status'] === 'failed' || Date.now() > deadline) return view;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
const urlOf = (answer: RestAnswer): string => String(fieldsOf(answer)['downloadUrl']);

describe('the orders export API (P4.S2 Task 8)', () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];

  it("writes the store's orders on the delivery sheet as CSV, under the store's export key, and logs the export", async () => {
    // Arrange
    await kit.place(store());
    await kit.place(store());
    await kit.http().asOwner(a());
    const listed = (fieldsOf(await kit.http().rest('GET', `/orders?storeIds=${store().id}&limit=100`))['items'] ??
      []) as unknown[];

    // Act
    const answer = await exportOf({ storeId: store().id, scope: 'all', template: 'delivery-sheet', format: 'csv' });

    // Assert
    const view = fieldsOf(answer);
    expect(answer.status).toBe(200);
    expect(view).toMatchObject({ status: 'done', format: 'csv', rowCount: listed.length, errorCode: null });
    expect(keyOf(urlOf(answer))).toBe(`exports/b/${a().businessId}/s/${store().id}/exports/${String(view['id'])}/file`);
    const expires = new URL(urlOf(answer)).searchParams.get('expires') ?? '';
    expect(Date.parse(expires) - Date.now()).toBeGreaterThan((ORDER_EXPORT_DOWNLOAD_TTL_SECONDS - 60) * 1000);
    const [header, ...rows] = await fileRowsOf(suite.app, urlOf(answer), 'csv');
    expect(header).toEqual(['Order number', 'Customer', 'Phone', 'Wilaya', 'Commune', 'Address', 'Delivery', 'Total']);
    expect(rows).toHaveLength(listed.length);
    expect(rows.every((row) => /^0\d{9}$/u.test(row[2] ?? ''))).toBe(true);
    expect(rows.every((row) => !/^\d+$/u.test(row[3] ?? '') && !/^\d+$/u.test(row[4] ?? ''))).toBe(true);
    const logged = await kit
      .http()
      .sql<{ n: number }>('SELECT count(*)::int AS n FROM activity_log WHERE "entityId" = $1 AND action = $2', [
        view['id'],
        ACTIVITY_ACTIONS.ORDER_EXPORTED,
      ]);
    expect(logged[0]?.n).toBe(1);
  });

  it('writes this page only, as xlsx, and answers the same over GraphQL', async () => {
    // Arrange
    await kit.place(store());
    await kit.http().asOwner(a());
    const newest = ((fieldsOf(await kit.http().rest('GET', `/orders?storeIds=${store().id}&limit=1`))['items'] ??
      []) as { orderNumber: string }[])[0];
    const body = { storeId: store().id, scope: 'page', template: 'accounting', format: 'xlsx', query: { limit: 1 } };

    // Act
    const rest = await exportOf(body);
    const graphql = await kit.gql(START, { input: body });

    // Assert
    expect(fieldsOf(rest)).toMatchObject({ status: 'done', rowCount: 1 });
    const [header, row] = await fileRowsOf(suite.app, urlOf(rest), 'xlsx');
    expect(header?.[0]).toBe('Order number');
    expect(row?.[0]).toBe(newest?.orderNumber);
    expect(graphql.data?.['startCodOrderExport']).toMatchObject({ status: 'done', format: 'xlsx', rowCount: 1 });
  });

  it('refuses an agent without orders.view-all on the store, another business\'s store and a caller without orders.view', async () => {
    // Arrange
    const body = { storeId: store().id, scope: 'all', template: 'everything', format: 'csv' };
    const foreign = { ...body, storeId: suite.fixtures.b.stores[0].id };

    // Act
    await kit.http().asMember(a(), ['orders.view']);
    const agent = await exportOf(body);
    await kit.http().asMember(a(), [...VIEW_ALL], [a().stores[1]]);
    const otherStore = await exportOf(body);
    await kit.http().asOwner(a());
    const foreignStore = await exportOf(foreign);
    await kit.http().asMember(a(), ['orders.confirm']);
    const noView = await exportOf(body);

    // Assert
    expect([agent, otherStore, foreignStore].map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [403, 'order-ops.list-store-refused'],
      [403, 'order-ops.list-store-refused'],
      [403, 'order-ops.list-store-refused'],
    ]);
    expect(noView.status).toBe(403);
  });

  it('answers 400 for a body the schema refuses', async () => {
    // Arrange
    await kit.http().asOwner(a());

    // Act
    const answer = await exportOf({ storeId: store().id, scope: 'all', template: 'everything', format: 'pdf' });

    // Assert
    expect([answer.status, fieldsOf(answer)['code']]).toEqual([400, 'order-ops.invalid-input']);
  });

  it(
    'queues an export above 500 orders; the worker writes the file and the status read answers it done',
    async () => {
      // Arrange
      const bulk = a().stores[1];
      const seed = await kit.place(bulk);
      await copiesOf(kit.http(), seed.codOrderId, 700_000, QUEUED_COPIES);
      await kit.http().asOwner(a());
      const body = { storeId: bulk.id, scope: 'all', template: 'delivery-sheet', format: 'xlsx' };

      // Act
      const started = await exportOf(body);
      const finished = await settled(String(fieldsOf(started)['id']));
      const graphql = await kit.gql(STATUS, { id: fieldsOf(started)['id'] });

      // Assert
      expect(fieldsOf(started)).toMatchObject({ status: 'queued', downloadUrl: null });
      expect(finished).toMatchObject({ status: 'done', rowCount: QUEUED_COPIES + 1, errorCode: null });
      expect(keyOf(String(finished['downloadUrl']))).toBe(
        `exports/b/${a().businessId}/s/${bulk.id}/exports/${String(finished['id'])}/file`,
      );
      expect(await fileRowsOf(suite.app, String(finished['downloadUrl']), 'xlsx')).toHaveLength(QUEUED_COPIES + 2);
      expect(graphql.data?.['codOrderExport']).toMatchObject({ status: 'done', rowCount: QUEUED_COPIES + 1 });
      const logged = await kit
        .http()
        .sql<{ actor: number | null }>(
          'SELECT "actorAdministratorId" AS actor FROM activity_log WHERE "entityId" = $1 AND action = $2',
          [finished['id'], ACTIVITY_ACTIONS.ORDER_EXPORTED],
        );
      expect(logged).toHaveLength(1);
      expect(logged[0]?.actor).not.toBeNull();
    },
    SLOW_TEST_MS,
  );

  it("answers not found for another business's export and to an agent without orders.view-all", async () => {
    // Arrange
    await kit.http().asOwner(a());
    const ownExport = await exportOf({ storeId: store().id, scope: 'all', template: 'everything', format: 'csv' });
    const id = String(fieldsOf(ownExport)['id']);

    // Act
    await kit.http().asOwner(suite.fixtures.b);
    const foreign = await kit.http().rest('GET', `/orders/exports/${id}`);
    const foreignGraphql = await kit.gql(STATUS, { id });
    await kit.http().asMember(a(), ['orders.view']);
    const agent = await kit.http().rest('GET', `/orders/exports/${id}`);

    // Assert
    expect([foreign, agent].map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [404, 'order-ops.export-not-found'],
      [404, 'order-ops.export-not-found'],
    ]);
    expect(foreignGraphql.code).toBe('order-ops.export-not-found');
  });

  it('refuses a filter finding more orders than one export writes, before writing anything', async () => {
    // Arrange
    const bulk = a().stores[1];
    const seed = await kit.place(bulk);
    await copiesOf(kit.http(), seed.codOrderId, 800_000, ORDER_EXPORT_MAX_ROWS);
    await kit.http().asOwner(a());

    // Act
    const answer = await exportOf({ storeId: bulk.id, scope: 'all', template: 'everything', format: 'csv' });

    // Assert
    expect([answer.status, fieldsOf(answer)['code']]).toEqual([422, 'order-ops.export-too-many-rows']);
  });
});
