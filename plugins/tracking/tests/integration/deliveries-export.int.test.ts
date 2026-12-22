import { ACTIVITY_LOG_SCHEMA } from '@cod/plugin-rbac';
import { TRACKING_ROUTES as R } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelsOf } from '../../../carriers/tests/integration/dispatch-parcels';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { copiesOf, fileRowsOf, keyOf } from '../../../order-ops/tests/integration/order-export-kit';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';

const suite = dispatchSuite(989, {
  after: [TrackingPlugin],
  partitionedSchemas: [PARCEL_EVENT_SCHEMA, ACTIVITY_LOG_SCHEMA],
});
const kit = dispatchKit(suite);
const { aParcel } = parcelsOf(kit);

/** Beyond the 500 a request writes, so the export runs as a job. */
const COPIES = 600;
const POLL_MS = 500;
const POLL_DEADLINE_MS = 120_000;
const EVERYTHING = ['orders.view', 'orders.view-all', 'tracking.view', 'tracking.view-all'] as const;

describe('the deliveries export (P5.S2)', { timeout: 300_000 }, () => {
  beforeAll(async () => {
    await kit.api().sql('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  }, TEST_TIMEOUT_MS);

  const dispatched = async () => {
    const made = await aParcel('finds', answering({ awaitingValidation: false }));
    await kit.run(made.parcelId);
    await kit.api().asOwner(suite.fixtures.a);
    const [row] = await kit
      .api()
      .sql<{ storeId: string }>('SELECT "storeId"::text AS "storeId" FROM cod_order WHERE id = $1', [
        made.order.codOrderId,
      ]);
    return { id: made.order.codOrderId, storeId: row?.storeId ?? '', parcelId: made.parcelId };
  };
  const ask = (body: object) => kit.api().rest('POST', R.export, body);
  const view = (answer: { body: unknown }) => answer.body as Record<string, unknown>;
  const rowsOf = (answer: { body: unknown }, format: string) =>
    fileRowsOf(suite.app, String(view(answer)['downloadUrl']), format);

  it.each(['csv', 'xlsx'])(
    'writes each template as %s, a carrier word that looks like a formula as text',
    async (format) => {
      // Arrange
      const { id, storeId } = await dispatched();
      await kit.api().sql(`UPDATE cod_order SET "rawTrackingStatus" = '=1+1' WHERE id = $1`, [id]);
      const [order] = await kit
        .api()
        .sql<{ number: string; tracking: string }>(
          'SELECT "orderNumber" AS number, "trackingNumber" AS tracking FROM cod_order WHERE id = $1',
          [id],
        );
      const base = { storeId, scope: 'page', format, query: { ids: [id] } };

      // Act
      const answers = [];
      for (const template of ['deliveries', 'follow-up', 'cash-reconciliation']) {
        answers.push(await ask({ ...base, template }));
      }

      // Assert
      expect(answers.map((answer) => [answer.status, view(answer)['rowCount']])).toEqual([
        [200, 1],
        [200, 1],
        [200, 1],
      ]);
      expect(keyOf(String(view(answers[0] ?? { body: {} })['downloadUrl']))).toContain(`/s/${storeId}/exports/`);
      for (const answer of answers) {
        const [header, row] = await rowsOf(answer, format);
        expect(row).toContain(order?.number);
        expect(row).toContain(order?.tracking);
        expect(header).toContain('Tracking number');
        expect(row).not.toContain('=1+1');
      }
      const all = await rowsOf(answers[0] ?? { body: {} }, format);
      expect(all[1]?.some((cell) => cell.endsWith('=1+1'))).toBe(true);
    },
  );

  it('keeps the tracking filter on a queued export, which its worker writes', async () => {
    // Arrange
    const { id, storeId } = await dispatched();
    const other = await dispatched();
    await kit.api().sql('UPDATE cod_order SET "lateSince" = now() WHERE id = $1', [id]);
    // Only its `sql` is used.
    await copiesOf(kit.api() as unknown as Parameters<typeof copiesOf>[0], id, 7_000_000, COPIES);

    // Act
    const queued = await ask({ storeId, scope: 'all', template: 'follow-up', format: 'csv', query: { late: '1' } });
    const deadline = Date.now() + POLL_DEADLINE_MS;
    let done = queued;
    while (view(done)['status'] !== 'done' && view(done)['status'] !== 'failed' && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      done = await kit.api().rest('GET', `/orders/exports/${String(view(queued)['id'])}`);
    }

    // Assert
    expect(view(queued)['status'], queued.text).toBe('queued');
    expect(view(done)).toMatchObject({ status: 'done', rowCount: COPIES + 1 });
    const [, ...rows] = await rowsOf(done, 'csv');
    const [late] = await kit
      .api()
      .sql<{ tracking: string }>('SELECT "trackingNumber" AS tracking FROM cod_order WHERE id = $1', [other.id]);
    expect(rows.some((row) => row.includes(late?.tracking ?? ''))).toBe(false);
  });

  it('needs tracking.view-all, hides its file from who lacks it, from business B and from the orders export', async () => {
    // Arrange
    const { storeId } = await dispatched();
    const body = { storeId, scope: 'all', template: 'follow-up', format: 'csv' };
    const made = await ask(body);
    const path = `/orders/exports/${String(view(made)['id'])}`;

    // Act
    const byOrders = await kit.api().rest('POST', '/orders/export', body);
    await kit.api().asMember(suite.fixtures.a, ['orders.view', 'orders.view-all', 'tracking.view']);
    const forbidden = await ask(body);
    const hidden = await kit.api().rest('GET', path);
    await kit.api().asMember(suite.fixtures.a, EVERYTHING);
    const allowed = await kit.api().rest('GET', path);
    await kit.api().asOwner(suite.fixtures.b);
    const byB = [await ask(body), await kit.api().rest('GET', path)];

    // Assert
    expect(made.status, made.text).toBe(200);
    expect([byOrders.status, forbidden.status, hidden.status, allowed.status]).toEqual([400, 403, 404, 200]);
    expect(byB.map(({ status }) => status)).toEqual([403, 404]);
  });
});
