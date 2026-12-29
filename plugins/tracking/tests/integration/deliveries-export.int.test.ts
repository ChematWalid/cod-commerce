import { ACTIVITY_LOG_SCHEMA } from '@cod/plugin-rbac';
import { TRACKING_ROUTES as R, toBusinessId, vendurePermissionName } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelsOf } from '../../../carriers/tests/integration/dispatch-parcels';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { copiesOf, fileRowsOf, holdsInWorker, keyOf } from '../../../order-ops/tests/integration/order-export-kit';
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
  const settled = async (started: { body: unknown }) => {
    const deadline = Date.now() + POLL_DEADLINE_MS;
    let answer = started;
    while (view(answer)['status'] !== 'done' && view(answer)['status'] !== 'failed' && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      answer = await kit.api().rest('GET', `/orders/exports/${String(view(started)['id'])}`);
    }
    return answer;
  };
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
    const done = await settled(queued);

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

  describe('the payout column (D6342)', () => {
    const CASH = 'finance.carrier-cash.view';
    const HEADER = 'Payment';
    const reconciliation = (storeId: string, more: object = {}) => ({
      ...{ storeId, scope: 'all', template: 'cash-reconciliation', format: 'csv' },
      ...more,
    });
    const linkOf = async (answer: { body: unknown }) =>
      (await kit.api().rest('GET', `/orders/exports/${String(view(answer)['id'])}`)).status;

    it.each([
      ['without the key', [...EVERYTHING], undefined],
      ['with the key on one of two stores', [...EVERYTHING, CASH], 1],
    ] as const)('is not written, nor filtered by, %s', async (_who, grants, stores) => {
      const { id, storeId } = await dispatched();
      const { a } = suite.fixtures;
      await kit.api().asMember(a, grants, stores === undefined ? undefined : a.stores.slice(0, stores));

      const written = await ask(reconciliation(storeId, { scope: 'page', query: { ids: [id] } }));
      const filtered = await ask(reconciliation(storeId, { template: 'follow-up', query: { payout: 'paid' } }));

      expect(written.status, written.text).toBe(200);
      expect((await rowsOf(written, 'csv'))[0]).not.toContain(HEADER);
      expect(filtered.status).toBe(403);
    });

    it('is not written in the background either', async () => {
      const { id, storeId } = await dispatched();
      await copiesOf(kit.api() as unknown as Parameters<typeof copiesOf>[0], id, 8_000_000, COPIES);
      await kit.api().asMember(suite.fixtures.a, EVERYTHING);

      const queued = await ask(reconciliation(storeId));
      const done = await settled(queued);

      expect([view(queued)['status'], view(done)['status']]).toEqual(['queued', 'done']);
      expect((await rowsOf(done, 'csv'))[0]).not.toContain(HEADER);
    });

    it('is downloaded by its requester alone, and by them only while they hold the key', async () => {
      const { a } = suite.fixtures;
      const { id, storeId } = await dispatched();
      const requester = await kit.api().member(a, [...EVERYTHING, CASH]);
      await kit.api().team.signIn(requester, a.stores[0]);
      const written = await ask(reconciliation(storeId, { scope: 'page', query: { ids: [id] } }));
      const [store] = await kit
        .api()
        .sql<{ channelId: string }>('SELECT "channelId"::text AS "channelId" FROM store WHERE id = $1', [storeId]);
      const actor = { administratorId: requester.administratorId, businessId: toBusinessId(a.businessId) };
      const workerAllows = async () => {
        const ctx = (await kit.api().scopeOf(a)).ctx;
        return holdsInWorker(suite.app, ctx, actor, store?.channelId ?? '', CASH);
      };
      const own = [await linkOf(written), await workerAllows()];

      await kit.api().asMember(a, [...EVERYTHING, CASH]);
      const others = await linkOf(written);
      await kit.api().sql(
        `UPDATE role SET permissions = replace(permissions, $1, 'Authenticated') WHERE id IN (
           SELECT held."roleId" FROM user_roles_role held JOIN administrator a ON a."userId" = held."userId"
            WHERE a.id = $2)`,
        [vendurePermissionName(CASH), requester.administratorId],
      );
      await kit.api().team.signIn(requester, a.stores[0]);
      const lost = [await linkOf(written), await workerAllows()];

      expect((await rowsOf(written, 'csv'))[0]).toContain(HEADER);
      expect(own).toEqual([200, true]);
      expect(others).toBe(404);
      expect(lost).toEqual([404, false]);
    });
  });
});
