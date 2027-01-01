import {
  type PermissionKey,
  TRACKING_ERROR_CODES as C,
  TRACKING_ROUTES as R,
  type TrackingDetail,
  type TrackingListPage,
} from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { correctEndKit } from './correct-end-kit';
import type { EndedParcel } from './parcel-ends-kit';

const suite = dispatchSuite(915, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const { dispatched, hear, correct, correctionsOf, standingOf } = correctEndKit(suite, kit);

const PARTIAL = { status: null, rawStatus: 'Partiel' } as const;
const CAME_BACK = { status: 'returned', rawStatus: 'Retour remis', eventKey: 'came back' } as const;
const TRACKER: readonly PermissionKey[] = ['orders.view', 'orders.view-all', 'tracking.view', 'tracking.view-all'];

const detailOf = async ({ order }: EndedParcel) => {
  const { status, body } = await kit.api().rest('GET', pathOf(R.parcel, order.codOrderId));
  expect(status).toBe(200);
  return body as unknown as TrackingDetail;
};
const post = async (route: string, { order }: EndedParcel) => {
  const { status, body } = await kit.api().rest('POST', pathOf(route, order.codOrderId));
  return [status, body['code']];
};
const partlySaid = async (kind: 'finds' | 'neither' = 'finds') => {
  const made = await dispatched(kind);
  expect(await hear(made.parcelId, { ...PARTIAL, eventKey: 'partial' })).toBe('raw-only');
  await kit.api().asOwner(suite.fixtures.a);
  return made;
};
const markedDelivered = async () => {
  const made = await partlySaid();
  expect(await post(R.deliver, made)).toEqual([201, undefined]);
  return made;
};

describe("a carrier's word that the buyer kept only part (D6617)", { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => {
    Object.assign(fakes.finds, { readsAsPartlyAccepted: (word: string) => word === 'Partiel' });
  });

  it('moves nothing, and lets staff say delivered and nothing else, until the carrier says another word', async () => {
    const made = await partlySaid();

    const asked = await detailOf(made);
    const list = (await kit.api().rest('GET', `${R.list}?limit=100`)).body as unknown as TrackingListPage;
    const returned = await post(R.return, made);
    await hear(made.parcelId, { status: 'out-for-delivery', rawStatus: 'En livraison', eventKey: 'again' });
    const followed = await detailOf(made);
    const refused = await post(R.deliver, made);
    await hear(made.parcelId, { ...PARTIAL, eventKey: 'partial again' });
    const delivered = await post(R.deliver, made);

    expect(asked).toMatchObject({
      ...{ saysPartlyAccepted: true, rawTrackingStatus: 'Partiel', trackingStatus: 'to-desk' },
      ...{ canDeliver: true, canReturn: false, canUpdateStatus: false, canRecordAcceptance: false },
    });
    expect(list.items.find(({ id }) => id === made.order.codOrderId)).toMatchObject({ saysPartlyAccepted: true });
    expect(returned).toEqual([422, C.NOT_MANUAL_CARRIER]);
    expect(followed).toMatchObject({ saysPartlyAccepted: false, canDeliver: false });
    expect(refused).toEqual([422, C.NOT_MANUAL_CARRIER]);
    expect(delivered).toEqual([201, undefined]);
    expect(await detailOf(made)).toMatchObject({
      ...{ trackingStatus: 'delivered', rawTrackingStatus: 'Partiel', saysPartlyAccepted: true },
      ...{ canRecordAcceptance: true, acceptance: null },
    });
  });

  it('is no such word when another carrier says it', async () => {
    const made = await partlySaid('neither');

    expect(await detailOf(made)).toMatchObject({ saysPartlyAccepted: false, canDeliver: false });
    expect(await post(R.deliver, made)).toEqual([422, C.NOT_MANUAL_CARRIER]);
  });

  it("is told to its own business only, and opens nothing on another's parcel", async () => {
    const made = await partlySaid();
    await kit.api().asOwner(suite.fixtures.b);

    const read = await kit.api().rest('GET', pathOf(R.parcel, made.order.codOrderId));
    const delivered = await post(R.deliver, made);
    const heard = await hear(made.parcelId, { ...PARTIAL, eventKey: 'from b' }, suite.fixtures.b);

    expect([read.status, delivered[0], heard]).toEqual([404, 404, 'not-found']);
    expect(await kit.rowOf(made.parcelId)).toMatchObject({ trackingStatus: 'to-desk' });
  });

  it('makes a later "returned" only dispute the delivery staff said', async () => {
    const made = await markedDelivered();

    expect(await hear(made.parcelId, CAME_BACK)).toBe('after-terminal');

    expect(await correctionsOf(made)).toEqual([]);
    expect(await standingOf(made)).toMatchObject({
      status: 'Delivered',
      parcel: { trackingStatus: 'delivered', disputedAt: expect.any(Date) as Date },
    });
  });

  it('lets staff correct at once, with a reason, a parcel that came back before they acted', async () => {
    const made = await partlySaid();
    expect(await hear(made.parcelId, CAME_BACK)).toBe('applied');
    await kit.api().asMember(suite.fixtures.a, [...TRACKER, 'orders.parcels.correct-end', 'orders.acceptance.record']);

    const before = await detailOf(made);
    const list = (await kit.api().rest('GET', `${R.list}?limit=100`)).body as unknown as TrackingListPage;
    const unexplained = await correct(made, 'delivered');
    const corrected = await correct(made, 'delivered', { reason: 'The buyer kept two of three' });

    expect(before).toMatchObject({
      ...{ trackingStatus: 'returned', rawTrackingStatus: 'Retour remis', saysPartlyAccepted: true },
      end: { end: 'returned', source: 'carrier', correction: 'with-reason' },
    });
    expect(list.items.find(({ id }) => id === made.order.codOrderId)).toMatchObject({ saysPartlyAccepted: true });
    expect([unexplained.status, unexplained.body['code']]).toEqual([422, C.CORRECTION_REASON_REQUIRED]);
    expect([corrected.status, corrected.body['code']]).toEqual([201, undefined]);
    expect(await detailOf(made)).toMatchObject({
      ...{ trackingStatus: 'delivered', saysPartlyAccepted: false },
      ...{ canRecordAcceptance: true, acceptance: null },
    });
  });

  it("keeps the usual wait for another carrier's plain return", async () => {
    const made = await partlySaid('neither');
    expect(await hear(made.parcelId, CAME_BACK)).toBe('applied');

    const refused = await correct(made, 'delivered', { reason: 'I say so' });

    expect([refused.status, refused.body['code']]).toEqual([409, C.END_IS_THE_CARRIERS]);
    expect(await detailOf(made)).toMatchObject({ saysPartlyAccepted: false, end: { correction: null } });
  });
});

describe('who may record what the buyer kept', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is a member with the permission who reaches the order', async () => {
    const made = await markedDelivered();
    const { a } = suite.fixtures;
    const mayRecord = async (grants: readonly PermissionKey[]) => {
      await kit.api().asMember(a, grants);
      return (await detailOf(made)).canRecordAcceptance;
    };

    const without = await mayRecord(TRACKER);
    const holding = await mayRecord([...TRACKER, 'orders.acceptance.record']);
    const notAssigned = await mayRecord([
      ...(['orders.view', 'tracking.view', 'tracking.view-all'] as const),
      'orders.acceptance.record',
    ]);

    expect([without, holding, notAssigned]).toEqual([false, true, false]);
  });

  it('has nothing more to record once an acceptance stands, sees its cash and no payout', async () => {
    const made = await markedDelivered();
    await kit
      .api()
      .sql(`UPDATE cod_order SET "acceptanceId" = 900, "acceptanceVersion" = 900, "acceptedTotal" = 1 WHERE id = $1`, [
        made.order.codOrderId,
      ]);
    await kit.api().asMember(suite.fixtures.a, [...TRACKER, 'orders.acceptance.record']);

    const detail = await detailOf(made);

    expect(detail).toMatchObject({
      ...{ saysPartlyAccepted: false, canRecordAcceptance: false },
      ...{ acceptance: { cash: 1 }, rawTrackingStatus: 'Partiel' },
    });
    expect(detail).not.toHaveProperty('payoutState');
  });
});
