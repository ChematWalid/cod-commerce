import { TenantTransaction } from '@cod/plugin-tenancy';
import { TRACKING_ROUTES } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { PARCEL_EVENT_SCHEMA, ParcelEndIds, TrackingPlugin, UnknownParcelEndError } from '../../index';
import { scopedTransactions } from '../../infrastructure/apply-parcel-event.providers';
import { type EndedParcel, parcelEndsKit } from './parcel-ends-kit';

const suite = dispatchSuite(1015, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const { dispatched, hear, endsOf, orderEndOf, atOnce, endedByOldVersion } = parcelEndsKit(suite, kit);

const askedBy = async ({ order }: Pick<EndedParcel, 'order'>, business: BusinessFixture = suite.fixtures.a) =>
  scopedTransactions(suite.app.get(TenantTransaction)).run(await kit.api().scopeOf(business), (tx) =>
    suite.app.get(ParcelEndIds).endIdOf(tx, order.codOrderId),
  );

describe("another plugin asks for the id of an order's end", { timeout: TEST_TIMEOUT_MS }, () => {
  it('gets the recorded one, and nothing is written again', async () => {
    const made = await dispatched();
    await hear(made.parcelId, { status: 'delivered' });
    const [recorded] = await endsOf(made.parcelId);

    expect(await askedBy(made)).toBe(recorded?.['id']);
    expect(await endsOf(made.parcelId)).toEqual([recorded]);
  });

  it('gets one written now for a parcel that ended under an older version', async () => {
    const made = await endedByOldVersion();

    const endId = await askedBy(made);

    expect(await endsOf(made.parcelId)).toMatchObject([{ id: endId, end: 'delivered', stageBefore: 'to-desk' }]);
    expect(await orderEndOf(made)).toBe(endId);
  });

  it('gets the same one when two ask at once', async () => {
    const made = await endedByOldVersion();

    const [first, second] = await atOnce(made, [() => askedBy(made), () => askedBy(made)]);

    expect(first).toEqual(expect.any(String));
    expect(second).toBe(first);
    expect(await endsOf(made.parcelId)).toHaveLength(1);
  });

  it('gets the same one when the carrier contradicts the end meanwhile', async () => {
    const made = await endedByOldVersion();

    const [endId] = await atOnce<unknown>(made, [
      () => askedBy(made),
      () => hear(made.parcelId, { status: 'returned' }),
    ]);

    expect(await endsOf(made.parcelId)).toMatchObject([{ id: endId }]);
  });

  it('is given to the drawer of a parcel that ended under an older version', async () => {
    const made = await endedByOldVersion();
    await kit.api().asOwner(suite.fixtures.a);

    const seen = await kit.api().rest('GET', pathOf(TRACKING_ROUTES.parcel, made.order.codOrderId));

    const [recorded] = await endsOf(made.parcelId);
    expect(seen.status).toBe(200);
    expect(seen.body['end']).toMatchObject({ id: recorded?.['id'], end: 'delivered' });
  });

  it('leaves the drawer without one when the history does not tell the end', async () => {
    const made = await endedByOldVersion();
    await kit.api().sql('DELETE FROM parcel_event WHERE "parcelId" = $1', [made.parcelId]);
    await kit.api().asOwner(suite.fixtures.a);

    const seen = await kit.api().rest('GET', pathOf(TRACKING_ROUTES.parcel, made.order.codOrderId));

    expect([seen.status, seen.body['end']]).toEqual([200, null]);
  });

  it('gets null for an order without a parcel and for a parcel on its way', async () => {
    const order = await kit.confirmed();
    const onItsWay = await dispatched();

    expect([await askedBy({ order }), await askedBy(onItsWay)]).toEqual([null, null]);
  });

  it('is refused when the history does not tell the end, and nothing is written', async () => {
    const made = await endedByOldVersion();
    await kit.api().sql('DELETE FROM parcel_event WHERE "parcelId" = $1', [made.parcelId]);

    await expect(askedBy(made)).rejects.toThrow(UnknownParcelEndError);

    expect(await endsOf(made.parcelId)).toEqual([]);
    expect(await orderEndOf(made)).toBeNull();
  });

  it("learns nothing of another business's order, and writes nothing on it", async () => {
    const made = await endedByOldVersion();

    expect(await askedBy(made, suite.fixtures.b)).toBeNull();

    expect(await endsOf(made.parcelId)).toEqual([]);
    expect(await orderEndOf(made)).toBeNull();
  });
});
