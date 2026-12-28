import {
  BUSINESS_TIME_ZONE,
  dayOf,
  type PermissionKey,
  TRACKING_ERROR_CODES as C,
  TRACKING_ROUTES as R,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { type EndedParcel, parcelEndsKit } from './parcel-ends-kit';

const suite = dispatchSuite(1016, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const { dispatched, hear, endsOf, heardEndsOf, atOnce } = parcelEndsKit(suite, kit);

const DAY_MS = 86_400_000;
const inDays = (days: number) => dayOf(new Date(Date.now() + days * DAY_MS), BUSINESS_TIME_ZONE);
const REASON = 'The driver says the van was robbed';
const READ: readonly PermissionKey[] = ['orders.view', 'orders.view-all', 'tracking.view', 'tracking.view-all'];

const markLost = ({ order }: Pick<EndedParcel, 'order'>, body: object = {}) =>
  kit.api().rest('POST', pathOf(R.lost, order.codOrderId), { reason: REASON, lostAt: inDays(0), ...body });
const codeOf = ({ status, body }: Awaited<ReturnType<typeof markLost>>) => [status, body['code']];
const setStatus = ({ order }: EndedParcel, status: string) =>
  kit.api().sql('UPDATE cod_order SET status = $2 WHERE id = $1', [order.codOrderId, status]);
const topicsOf = async ({ order }: EndedParcel) =>
  (
    await kit
      .api()
      .sql<{ topic: string }>('SELECT topic FROM outbox_event WHERE "aggregateId" = $1 ORDER BY id', [order.codOrderId])
  ).map(({ topic }) => topic);
const activityOf = ({ order }: EndedParcel) =>
  kit.api().sql(
    `SELECT summary, "storeId", diff->'changedFields' AS fields FROM activity_log
         WHERE "entityId" = $1 AND summary = 'Parcel marked lost'`,
    [order.codOrderId],
  );
const expectNothingWritten = async (made: EndedParcel) => {
  expect(await endsOf(made.parcelId)).toEqual([]);
  expect(await heardEndsOf(made)).toEqual([]);
  expect(await activityOf(made)).toEqual([]);
  expect(await kit.orderRowOf(made.order)).toMatchObject({ lostAt: null, endId: null });
};

describe('marking a parcel lost', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each(['finds', 'neither'] as const)(
    'returns the order with the mark, and records one end and one event, on the carrier "%s"',
    async (kind) => {
      const made = await dispatched(kind);

      const answer = await markLost(made);

      expect([answer.status, answer.body]).toEqual([
        201,
        expect.objectContaining({ trackingStatus: 'lost', status: 'Returned', canMarkLost: false }),
      ]);
      const [end, ...others] = await endsOf(made.parcelId);
      expect(others).toEqual([]);
      expect(end).toMatchObject({
        end: 'lost',
        source: 'staff',
        reason: REASON,
        actorId: expect.any(Number) as number,
      });
      expect(await kit.orderRowOf(made.order)).toMatchObject({
        status: 'Returned',
        trackingStatus: 'lost',
        lostAt: end?.['endedAt'],
        returnedAt: null,
        deliveredAt: null,
        endId: end?.['id'],
      });
      expect(await heardEndsOf(made)).toEqual([['lost', end?.['id']]]);
      expect(await topicsOf(made)).toContain('order.returned');
      expect(await activityOf(made)).toEqual([
        { summary: 'Parcel marked lost', storeId: made.order.storeId, fields: ['parcelEnd'] },
      ]);
    },
  );

  it('leaves a Cancelled order cancelled, with the mark', async () => {
    const made = await dispatched();
    await kit.api().sql(`UPDATE "order" SET state = 'Cancelled' WHERE id = $1`, [made.order.orderId]);
    await setStatus(made, 'Cancelled');

    expect((await markLost(made)).status).toBe(201);

    expect(await kit.orderRowOf(made.order)).toMatchObject({
      status: 'Cancelled',
      trackingStatus: 'lost',
      lostAt: expect.any(Date) as Date,
    });
    expect(await topicsOf(made)).not.toContain('order.returned');
  });

  it('dates a loss of an earlier day at the last thing heard of the parcel, never before it', async () => {
    const made = await dispatched();
    const yesterday = new Date(Date.now() - DAY_MS);
    await kit
      .api()
      .sql('UPDATE parcel SET "dispatchedAt" = $2, "lastEventAt" = $3 WHERE id = $1', [
        made.parcelId,
        new Date(Date.now() - 5 * DAY_MS),
        yesterday,
      ]);

    await markLost(made, { lostAt: inDays(-3) });

    expect(await endsOf(made.parcelId)).toMatchObject([{ endedAt: yesterday }]);
  });

  it.each([
    ['Confirmed', C.ORDER_NOT_SHIPPED],
    ['Returned', C.ORDER_NOT_SHIPPED],
    ['Delivered', C.ORDER_MARKED_DELIVERED],
  ])('is refused for a %s order, and nothing is written', async (status, code) => {
    const made = await dispatched();
    await setStatus(made, status);

    expect(codeOf(await markLost(made))).toEqual([409, code]);

    await expectNothingWritten(made);
  });

  it.each(['delivered', 'returned'] as const)('is refused for a parcel already %s', async (status) => {
    const made = await dispatched();
    await hear(made.parcelId, { status });

    expect(codeOf(await markLost(made))).toEqual([409, C.PARCEL_FINISHED]);

    expect(await endsOf(made.parcelId)).toMatchObject([{ end: status }]);
  });

  it('is refused for a parcel taken back, one still being sent and one asked back from its carrier', async () => {
    const [takenBack, sending, asked] = [await dispatched(), await dispatched(), await dispatched()];
    const setState = (parcelId: string, state: string) =>
      kit.api().sql('UPDATE parcel SET state = $2 WHERE id = $1', [parcelId, state]);
    await setState(takenBack.parcelId, 'undispatched');
    await setState(sending.parcelId, 'dispatching');
    Object.assign(fakes.finds.capabilities, { undispatch: true });
    const request = await kit.api().rest('POST', R.undispatch, { ids: [asked.order.codOrderId] });

    const answers = [await markLost(takenBack), await markLost(sending), await markLost(asked)];

    expect(request.status).toBe(202);
    expect(answers.map(codeOf)).toEqual([
      [409, C.PARCEL_FINISHED],
      [409, C.PARCEL_FINISHED],
      [409, C.PARCEL_BUSY],
    ]);
    for (const made of [takenBack, sending, asked]) await expectNothingWritten(made);
  });

  it.each([
    ['a day to come', () => ({ lostAt: inDays(2) }), C.LOST_DATE_INVALID],
    ['a day before the dispatch', () => ({ lostAt: inDays(-3) }), C.LOST_DATE_INVALID],
    ['no reason', () => ({ reason: ' ' }), C.INVALID_INPUT],
    ['no day', () => ({ lostAt: undefined }), C.INVALID_INPUT],
  ])('is refused with %s', async (_case, body, code) => {
    const made = await dispatched();

    expect(codeOf(await markLost(made, body()))).toEqual([422, code]);

    await expectNothingWritten(made);
  });

  it('is done once when two members ask at once', async () => {
    const made = await dispatched();

    const answers = await atOnce(made, [() => markLost(made), () => markLost(made)]);

    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await endsOf(made.parcelId)).toHaveLength(1);
    expect(await activityOf(made)).toHaveLength(1);
  });

  it('gives way to a delivery the carrier reports at the same moment, whichever is written first', async () => {
    const made = await dispatched();

    await atOnce<unknown>(made, [() => markLost(made), () => hear(made.parcelId, { status: 'delivered' })]);

    const ends = await endsOf(made.parcelId);
    const present = ends.at(-1);
    expect([['delivered'], ['lost', 'delivered']]).toContainEqual(ends.map(({ end }) => end));
    expect(present).toMatchObject({ source: 'carrier' });
    expect(await kit.orderRowOf(made.order)).toMatchObject({
      status: 'Delivered',
      trackingStatus: 'delivered',
      endId: present?.['id'],
    });
  });

  it('is not offered by the ordinary status route', async () => {
    const made = await dispatched('neither');

    const answer = await kit.api().rest('PATCH', pathOf(R.parcel, made.order.codOrderId), { trackingStatus: 'lost' });

    expect(codeOf(answer)).toEqual([422, C.INVALID_INPUT]);
    await expectNothingWritten(made);
  });
});

describe('who may mark a parcel lost', { timeout: TEST_TIMEOUT_MS }, () => {
  it('asks its own permission, within the reach of the member', async () => {
    const made = await dispatched();
    const { a } = suite.fixtures;
    const without: readonly PermissionKey[] = [...READ, 'tracking.update', 'orders.mark-delivered', 'orders.dispatch'];
    await kit.api().asMember(a, without);
    const refused = await markLost(made);
    await kit.api().asMember(a, ['orders.view', 'tracking.view', 'tracking.view-all', 'orders.parcels.mark-lost']);
    const unassigned = await markLost(made);
    await expectNothingWritten(made);
    await kit.api().asMember(a, [...READ, 'orders.parcels.mark-lost']);

    expect(refused.status).toBe(403);
    expect(codeOf(unassigned)).toEqual([404, C.NOT_FOUND]);
    expect((await markLost(made)).status).toBe(201);
  });

  it("finds none of business A's parcels for business B, and changes nothing", async () => {
    const made = await dispatched();
    await kit.api().asOwner(suite.fixtures.b);

    expect(codeOf(await markLost(made))).toEqual([404, C.NOT_FOUND]);

    await expectNothingWritten(made);
  });

  it('asks for a login', async () => {
    const made = await dispatched();
    await suite.environment.adminClient.asAnonymousUser();

    expect((await markLost(made)).status).toBe(403);

    await expectNothingWritten(made);
  });
});
