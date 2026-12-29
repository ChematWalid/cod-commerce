import { TRACKING_ROUTES, type TrackingDetail, type TrackingListPage, type TrackingViewCount } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelsOf } from '../../../carriers/tests/integration/dispatch-parcels';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';

const suite = dispatchSuite(980, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const { aParcel } = parcelsOf(kit);

describe('the tracking page API (P5.S2)', { timeout: TEST_TIMEOUT_MS }, () => {
  // The word search's operator; the migrations install it, this world has no migrations.
  beforeAll(async () => {
    // The carrier takes parcels back, so only the member's reach decides.
    Object.assign(fakes.finds.capabilities, { undispatch: true });
    await kit.api().sql('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  });

  const dispatched = async () => {
    const made = await aParcel('finds', answering({ awaitingValidation: false }));
    await kit.run(made.parcelId);
    await kit.api().asOwner(suite.fixtures.a);
    return made;
  };

  const get = async (path: string) => {
    const answer = await kit.api().rest('GET', path);
    return { status: answer.status, body: answer.body as unknown };
  };
  const idsOf = async (query: string): Promise<string[]> => {
    const { body } = (await get(`${TRACKING_ROUTES.list}?limit=100&${query}`)) as {
      status: number;
      body: TrackingListPage;
    };
    expect(body, query).toHaveProperty('items');
    return body.items.map((row) => row.id);
  };

  it('lists a dispatched order with its carrier and products, and narrows by view, search and filter', async () => {
    // Arrange
    const { order, parcelId } = await dispatched();
    const { trackingNumber } = await kit.rowOf(parcelId);

    // Act
    const { status, body } = (await get(`${TRACKING_ROUTES.list}?limit=100`)) as {
      status: number;
      body: TrackingListPage;
    };
    expect(body).toHaveProperty('items');
    const row = body.items.find((item) => item.id === order.codOrderId);

    // Assert
    expect(status).toBe(200);
    expect(row).toMatchObject({ trackingNumber, trackingStatus: 'to-desk', late: false, status: 'Shipped' });
    expect(row?.carrier?.system).toBe('noest');
    expect(row?.products[0]?.quantity).toBe(1);
    expect(await idsOf('view=on-the-way')).toContain(order.codOrderId);
    expect(await idsOf('view=delivered')).not.toContain(order.codOrderId);
    expect(await idsOf(`q=${String(trackingNumber)}`)).toEqual([order.codOrderId]);
    expect(await idsOf(`q=${String(row?.phoneE164)}`)).toContain(order.codOrderId);
    expect(await idsOf('late=1')).not.toContain(order.codOrderId);
    expect(await idsOf('dispatchedTo=2020-01-01')).toEqual([]);
    const counts = (await get(TRACKING_ROUTES.counts)) as { status: number; body: TrackingViewCount[] };
    expect(counts.body.find(({ view }) => view === 'delivered')).toMatchObject({ capped: false });
  });

  it('pages newest dispatch first', async () => {
    // Arrange
    const first = await dispatched();
    const second = await dispatched();

    // Act
    const newest = (await get(`${TRACKING_ROUTES.list}?limit=1`)) as { status: number; body: TrackingListPage };
    const next = (await get(`${TRACKING_ROUTES.list}?limit=1&after=${String(newest.body.pageInfo.endCursor)}`)) as {
      status: number;
      body: TrackingListPage;
    };

    // Assert
    expect([newest.body.items[0]?.id, next.body.items[0]?.id]).toEqual([
      second.order.codOrderId,
      first.order.codOrderId,
    ]);
  });

  it('opens a parcel with what the caller may do', async () => {
    // Arrange
    const { order } = await dispatched();

    // Act
    const { status, body } = (await get(pathOf(TRACKING_ROUTES.parcel, order.codOrderId))) as {
      status: number;
      body: TrackingDetail;
    };

    // Assert
    expect(status).toBe(200);
    expect(body).toMatchObject({ id: order.codOrderId, canValidate: false });
    expect(body.address).not.toBeUndefined();
  });

  it('says what the member must check on a parcel taken over (issue 662)', async () => {
    // Arrange
    const { order, parcelId } = await dispatched();
    const path = pathOf(TRACKING_ROUTES.parcel, order.codOrderId);
    const before = (await get(path)).body;
    await kit.api().sql(`UPDATE parcel SET "reasonDetail" = 'outdated' WHERE id = $1`, [parcelId]);

    // Act
    const { body } = await get(path);

    // Assert
    expect([before, body]).toMatchObject([{ check: null }, { check: 'amountUnsure' }]);
  });

  it('offers what the caller may do, and nothing on an order that is not theirs to act on', async () => {
    // Arrange
    const { order } = await dispatched();
    const path = pathOf(TRACKING_ROUTES.parcel, order.codOrderId);
    const flagsOf = async () => {
      const { body } = (await get(path)) as { body: TrackingDetail };
      return [body.id, body.canUndispatch, body.canPrint, body.canRefresh];
    };
    const acting = ['orders.view', 'orders.dispatch', 'orders.print-labels', 'tracking.view'] as const;

    // Act
    await kit.api().asMember(suite.fixtures.a, [...acting, 'orders.view-all', 'tracking.view-all']);
    const everyOrder = await flagsOf();
    await kit.api().asMember(suite.fixtures.a, [...acting, 'tracking.view-all']);
    const notAssigned = await flagsOf();
    const refused = await kit.api().rest('POST', TRACKING_ROUTES.labels, { ids: [order.codOrderId] });

    // Assert
    expect(everyOrder).toEqual([order.codOrderId, true, true, true]);
    expect(notAssigned).toEqual([order.codOrderId, false, false, false]);
    expect(refused.status).toBe(404);
  });

  it('shows an assignee without view-all only their own, and business B nothing of A', async () => {
    // Arrange
    const { order } = await dispatched();
    const path = pathOf(TRACKING_ROUTES.parcel, order.codOrderId);

    // Act + Assert
    await kit.api().asMember(suite.fixtures.a, ['orders.view', 'tracking.view']);
    expect(await idsOf('')).not.toContain(order.codOrderId);
    expect((await get(path)).status).toBe(404);
    await kit.api().asOwner(suite.fixtures.b);
    expect(await idsOf('')).not.toContain(order.codOrderId);
    expect((await get(path)).status).toBe(404);
  });

  it('narrows by stage, wilaya, delivery type, assignee and item count, all at once', async () => {
    // Arrange
    const { order } = await dispatched();
    const { body } = (await get(pathOf(TRACKING_ROUTES.parcel, order.codOrderId))) as { body: TrackingDetail };
    const matching = [
      'status=to-desk',
      `wilayaCodes=${body.wilayaCode}`,
      `deliveryType=${body.deliveryType}`,
      'assignee=none',
      'itemCountMin=1&itemCountMax=1',
    ];
    const other = [
      'status=suspended',
      `wilayaCodes=${body.wilayaCode === '16' ? '31' : '16'}`,
      `deliveryType=${body.deliveryType === 'home' ? 'stopdesk' : 'home'}`,
      'assignee=me',
      'itemCountMin=2',
    ];

    // Act and assert
    expect(await idsOf(matching.join('&'))).toContain(order.codOrderId);
    for (const filter of other) expect(await idsOf(filter), filter).not.toContain(order.codOrderId);
    await kit.api().asOwner(suite.fixtures.b);
    expect(await idsOf(matching.join('&'))).not.toContain(order.codOrderId);
  });

  it('refuses a filter it does not know the value of', async () => {
    await dispatched();
    expect((await get(`${TRACKING_ROUTES.list}?status=flying`)).status).toBe(422);
  });

  describe('the payout of an order (D6342)', () => {
    const TRACKER = ['orders.view', 'orders.view-all', 'tracking.view', 'tracking.view-all'] as const;
    const paidOrder = async () => {
      const { order } = await dispatched();
      await kit.api().sql(`UPDATE cod_order SET "payoutState" = 'paid' WHERE id = $1`, [order.codOrderId]);
      return order.codOrderId;
    };
    const answersFor = async (id: string) => {
      const list = (await get(`${TRACKING_ROUTES.list}?limit=100`)).body as TrackingListPage;
      const detail = (await get(pathOf(TRACKING_ROUTES.parcel, id))).body as TrackingDetail;
      const [order] = await kit
        .api()
        .sql<{ number: string }>('SELECT "orderNumber" AS number FROM cod_order WHERE id = $1', [id]);
      const one = `payout=paid&q=${encodeURIComponent(order?.number ?? '')}`;
      const filtered = await Promise.all(
        [
          `${TRACKING_ROUTES.list}?payout=paid`,
          `${TRACKING_ROUTES.counts}?payout=paid`,
          `${TRACKING_ROUTES.counts}?${one}`,
        ].map(get),
      );
      return {
        showsPayout: list.showsPayout,
        row: list.items.find((item) => item.id === id),
        detail,
        statuses: filtered.map(({ status }) => status),
      };
    };

    it('shows, and filters by, it for who sees the carrier cash of every store', async () => {
      const id = await paidOrder();
      await kit.api().asMember(suite.fixtures.a, [...TRACKER, 'finance.carrier-cash.view']);

      const { showsPayout, row, detail, statuses } = await answersFor(id);

      expect([showsPayout, row?.payoutState, detail.payoutState]).toEqual([true, 'paid', 'paid']);
      expect(statuses).toEqual([200, 200, 200]);
      expect(await idsOf('payout=paid')).toContain(id);
    });

    it.each([
      ['an order tracker', [...TRACKER], undefined],
      ['a member with the key on one of two stores', [...TRACKER, 'finance.carrier-cash.view'], 1],
    ] as const)('leaves it out of every answer, and refuses its filter, for %s', async (_who, grants, stores) => {
      const id = await paidOrder();
      const { a } = suite.fixtures;
      await kit.api().asMember(a, grants, stores === undefined ? undefined : a.stores.slice(0, stores));

      const { showsPayout, row, detail, statuses } = await answersFor(id);

      expect([showsPayout, row?.id, detail.id]).toEqual([false, id, id]);
      expect(row).not.toHaveProperty('payoutState');
      expect(detail).not.toHaveProperty('payoutState');
      expect(statuses).toEqual([403, 403, 403]);
    });
  });
});
