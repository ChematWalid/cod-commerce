import {
  BUSINESS_TIME_ZONE,
  CORRECTED_PARCEL_ENDS,
  dayOf,
  PARCEL_ENDS,
  TRACKING_ERROR_CODES as C,
  TRACKING_ROUTES as R,
} from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { ParcelEndRepository } from '../../infrastructure/parcel-end.repository';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { CORRECT, correctEndKit } from './correct-end-kit';
import type { EndedParcel } from './parcel-ends-kit';

const suite = dispatchSuite(1011, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...correctEndKit(suite, dispatching) };

const codeOf = ({ status, body }: Awaited<ReturnType<typeof kit.send>>) => [status, body['code']];
const LOST = { reason: 'The van was robbed', lostAt: dayOf(new Date(), BUSINESS_TIME_ZONE) };
const expectUntouched = async (made: EndedParcel, before: object) => {
  expect(await kit.standingOf(made)).toEqual(before);
  expect(await kit.correctionsOf(made)).toEqual([]);
  expect(await kit.topicsOf(made, 'parcel.end_corrected')).toEqual([]);
};

describe('correcting how a parcel ended', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => {
    Object.assign(fakes.neither.capabilities, { manualStatus: true });
  });

  it.each(
    PARCEL_ENDS.flatMap((from) => CORRECTED_PARCEL_ENDS.filter((to) => to !== from).map((to) => [from, to] as const)),
  )('%s, corrected to %s, stands like a parcel that only ever did that', async (from, to) => {
    const straight = await kit.dispatched('neither');
    await kit.hear(straight.parcelId, { status: 'in-transit', eventKey: 'moving' });
    if (to !== 'on_the_way') await kit.endedBy(straight, 'staff', to);
    const made = await kit.ended('staff', from);
    const [wrong] = await kit.endsOf(made.parcelId);
    const stock = await kit.stockIn();

    const answer = await kit.correct(made, to, to === 'lost' ? LOST : {});

    expect([answer.status, answer.body['code']]).toEqual([201, undefined]);
    expect(await kit.standingOf(made)).toEqual(await kit.standingOf(straight));
    expect(await kit.stockIn()).toEqual(stock);
    const [first, ...later] = await kit.endsOf(made.parcelId);
    const [correction, ...others] = await kit.correctionsOf(made);
    expect(first).toEqual(wrong);
    expect(others).toEqual([]);
    expect(correction).toMatchObject({ endId: wrong?.['id'], to, source: 'staff' });
    expect(later).toMatchObject(to === 'on_the_way' ? [] : [{ end: to, afterCorrectionId: correction?.['id'] }]);
    expect(await kit.topicsOf(made, 'parcel.end_corrected')).toMatchObject([{ endId: wrong?.['id'], from, to }]);
    expect(await kit.activityOf(made)).toHaveLength(1);
  });

  it('ends again the same way after a correction, with a second end and one correction', async () => {
    const made = await kit.ended('staff', 'delivered');
    await kit.correct(made, 'on_the_way');

    const delivered = await kit.api().rest('POST', pathOf(R.deliver, made.order.codOrderId), {});

    expect(delivered.status).toBe(201);
    expect(await kit.endsOf(made.parcelId)).toHaveLength(2);
    expect(await kit.correctionsOf(made)).toHaveLength(1);
    expect(await kit.standingOf(made)).toMatchObject({ status: 'Delivered', payments: [{ state: 'Settled' }] });
  });

  it('leaves a Cancelled order cancelled, without a payment', async () => {
    const made = await kit.dispatched('neither');
    await kit.api().sql(`UPDATE "order" SET state = 'Cancelled' WHERE id = $1`, [made.order.orderId]);
    await kit.api().sql(`UPDATE cod_order SET status = 'Cancelled' WHERE id = $1`, [made.order.codOrderId]);
    await kit.api().sql(`UPDATE payment SET state = 'Cancelled' WHERE "orderId" = $1`, [made.order.orderId]);
    await kit.endedBy(made, 'staff', 'returned');
    await kit.api().asOwner(suite.fixtures.a);

    expect((await kit.correct(made, 'on_the_way')).status).toBe(201);

    expect(await kit.standingOf(made)).toMatchObject({ status: 'Cancelled', dates: [], payments: [] });
  });

  it('does not touch an end the carrier told, until the carrier says otherwise', async () => {
    const made = await kit.ended('carrier', 'delivered');
    const before = await kit.standingOf(made);
    const seen = await kit.detailOf(made);

    const refused = await kit.correct(made, 'on_the_way', { reason: 'I say so' });
    await expectUntouched(made, before);
    await kit.hear(made.parcelId, { status: 'returned', rawStatus: 'Retour', eventKey: 'other' });
    const disputed = await kit.detailOf(made);
    const allowed = await kit.correct(made, 'returned');

    expect(codeOf(refused)).toEqual([409, C.END_IS_THE_CARRIERS]);
    expect(seen['end']).toMatchObject({ end: 'delivered', source: 'carrier', isDisputed: false, correction: null });
    expect(disputed['end']).toMatchObject({ isDisputed: true, correction: 'free' });
    expect(allowed.status).toBe(201);
    expect(allowed.body['corrections']).toMatchObject([
      { from: 'delivered', to: 'returned', source: 'staff', note: null },
    ]);
  });

  it.each([
    ['its login is refused', `UPDATE carrier_account SET status = 'auth_failed' WHERE id = $1`, 'accountId'],
    ['the carrier has no such parcel', `UPDATE parcel SET "carrierDeletedAt" = now() WHERE id = $1`, 'parcelId'],
    [
      'it said nothing new for two weeks',
      `UPDATE parcel SET "lastReportedAt" = now() - interval '14 days' WHERE id = $1`,
      'parcelId',
    ],
  ] as const)("asks why the carrier's own end is wrong once %s, and shows who said so", async (_case, silence, id) => {
    const made = await kit.ended('carrier', 'delivered');
    await kit.api().sql(silence, [made[id]]);
    const before = await kit.standingOf(made);

    const refused = await kit.correct(made, 'on_the_way');
    await expectUntouched(made, before);
    const answer = await kit.correct(made, 'on_the_way', { reason: 'Still at the desk' });

    expect(codeOf(refused)).toEqual([422, C.CORRECTION_REASON_REQUIRED]);
    expect(answer.status).toBe(201);
    expect(answer.body['corrections']).toMatchObject([
      { note: 'Still at the desk', by: expect.stringMatching(/\S/) as string },
    ]);
  });

  it('refuses an end the member no longer sees, and the end it has', async () => {
    const made = await kit.ended('staff', 'delivered');
    const endId = await kit.presentEndOf(made);
    const same = await kit.correct(made, 'delivered');
    await kit.correct(made, 'returned');

    const old = await kit.send(made.order.codOrderId, { endId, to: 'on_the_way' });

    expect([same, old].map(codeOf)).toEqual([
      [409, C.END_CHANGED],
      [409, C.END_CHANGED],
    ]);
    expect(await kit.correctionsOf(made)).toHaveLength(1);
  });

  it('is done once when two members ask at once', async () => {
    const made = await kit.ended('staff', 'delivered');
    const endId = await kit.presentEndOf(made);
    const ask = (to: string) => () => kit.send(made.order.codOrderId, { endId, to });

    const answers = await kit.atOnce(made, [ask('returned'), ask('on_the_way')]);

    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await kit.correctionsOf(made)).toHaveLength(1);
  });

  it('wins or loses whole against the end the carrier reports at the same moment', async () => {
    const made = await kit.ended('staff', 'delivered');
    const endId = await kit.presentEndOf(made);
    const report = () => kit.hear(made.parcelId, { status: 'returned', rawStatus: 'Retour', eventKey: 'final' });

    await kit.atOnce<unknown>(made, [() => kit.send(made.order.codOrderId, { endId, to: 'on_the_way' }), report]);

    expect(await kit.correctionsOf(made)).toHaveLength(1);
    expect(await kit.standingOf(made)).toMatchObject({ status: 'Returned', tracking: 'returned' });
  });
});

describe("the carrier's word after an end", { timeout: TEST_TIMEOUT_MS }, () => {
  const RETURNED = { status: 'returned', rawStatus: 'Retour', eventKey: 'final' } as const;

  it('corrects by itself what staff said', async () => {
    const made = await kit.ended('staff', 'delivered');

    expect(await kit.hear(made.parcelId, RETURNED)).toBe('corrected');
    expect(await kit.hear(made.parcelId, { ...RETURNED, isCurrent: true, eventKey: 'polled' })).toBe('unchanged');

    expect(await kit.correctionsOf(made)).toMatchObject([{ to: 'returned', source: 'carrier', actorId: null }]);
    expect(await kit.standingOf(made)).toMatchObject({ status: 'Returned', dates: ['returnedAt', 'endId'] });
    expect(await kit.activityOf(made)).toEqual([]);
  });

  it('changes nothing when it repeats the word of an end that was corrected, and ends it with another', async () => {
    const made = await kit.ended('carrier', 'delivered');
    await kit.hear(made.parcelId, RETURNED);
    await kit.hear(made.parcelId, { status: 'delivered', rawStatus: 'raw-delivered', eventKey: 'agrees' });
    await kit.silentFor(made, 14);
    await kit.correct(made, 'on_the_way', { reason: 'Never handed over' });
    const repeated = { status: 'delivered', rawStatus: 'raw-delivered', isCurrent: true } as const;

    const heard = [
      await kit.hear(made.parcelId, { ...repeated, eventKey: 'p1' }),
      await kit.hear(made.parcelId, { ...repeated, eventKey: 'p2' }),
      await kit.hear(made.parcelId, { ...RETURNED, isCurrent: true, eventKey: 'p3' }),
    ];

    expect(heard).toEqual(['unchanged', 'unchanged', 'applied']);
    expect(await kit.endsOf(made.parcelId)).toMatchObject([{ end: 'delivered' }, { end: 'returned' }]);
  });

  it('raises a doubt when it repeats that word with a newer date, and a member may adopt it', async () => {
    const made = await kit.ended('carrier', 'delivered');
    await kit.silentFor(made, 14);
    await kit.correct(made, 'on_the_way', { reason: 'Never handed over' });
    const repeated = {
      status: 'delivered',
      rawStatus: 'raw-delivered',
      occurredAt: new Date(),
      eventKey: 'again',
    } as const;

    const heard = await kit.hear(made.parcelId, repeated);
    const doubted = await kit.detailOf(made);
    const standing = await kit.standingOf(made);
    const adopted = await kit.api().rest('POST', pathOf(R.deliver, made.order.codOrderId), {});

    expect(heard).toBe('unchanged');
    expect(doubted).toMatchObject({ isEndRepeated: true, canDeliver: true, end: null });
    expect(standing).toMatchObject({ status: 'Shipped' });
    expect(adopted.status).toBe(201);
    expect(await kit.detailOf(made)).toMatchObject({ isEndRepeated: false, trackingStatus: 'delivered' });
    expect(await kit.endsOf(made.parcelId)).toMatchObject([{ source: 'carrier' }, { source: 'staff' }]);
  });
});

describe('who may correct an end', { timeout: TEST_TIMEOUT_MS }, () => {
  it('asks its own permission, and the one to mark lost as well for a loss', async () => {
    const made = await kit.ended('staff', 'delivered');
    const before = await kit.standingOf(made);
    const { a } = suite.fixtures;
    await kit.api().asMember(a, [...CORRECT.slice(0, -1), 'orders.parcels.mark-lost']);
    const without = await kit.correct(made, 'on_the_way');
    await kit.api().asMember(a, CORRECT);
    const lost = await kit.correct(made, 'lost', LOST);
    await expectUntouched(made, before);

    expect([without.status, lost.status]).toEqual([403, 404]);
    expect((await kit.correct(made, 'on_the_way')).status).toBe(201);
  });

  it('asks for a login, and finds no parcel of an order that is not theirs or of a store they do not hold', async () => {
    const made = await kit.ended('staff', 'delivered');
    const before = await kit.standingOf(made);
    const { a } = suite.fixtures;
    const assignedOnly = CORRECT.filter((key) => key !== 'orders.view-all' && key !== 'tracking.view-all');
    await suite.environment.adminClient.asAnonymousUser();
    const nobody = await kit.correct(made, 'on_the_way');
    await kit.api().asMember(a, assignedOnly);
    const unassigned = await kit.correct(made, 'on_the_way');
    await kit.api().asMember(a, CORRECT, [a.stores[1]]);
    const elsewhere = await kit.correct(made, 'on_the_way');

    expect(nobody.status).toBe(403);
    expect([unassigned, elsewhere].map(codeOf)).toEqual([
      [404, C.NOT_FOUND],
      [404, C.NOT_FOUND],
    ]);
    await expectUntouched(made, before);
  });

  it("finds none of business A's parcels, ends or corrections for business B", async () => {
    const made = await kit.ended('staff', 'delivered');
    const before = await kit.standingOf(made);
    const { b } = suite.fixtures;
    await kit.api().asOwner(b);

    const foreign = await kit.correct(made, 'on_the_way');
    await expectUntouched(made, before);
    await kit.api().asOwner(suite.fixtures.a);
    await kit.correct(made, 'on_the_way');

    expect(codeOf(foreign)).toEqual([404, C.NOT_FOUND]);
    const ends = suite.app.get(ParcelEndRepository);
    expect(await ends.correctionsOf(await kit.api().scopeOf(b), made.parcelId)).toEqual([]);
    expect(await ends.correctionsOf(await kit.api().scopeOf(suite.fixtures.a), made.parcelId)).toHaveLength(1);
  });

  it('the database refuses a second correction of one end, and an end of another parcel', async () => {
    const [made, other] = [await kit.ended('staff', 'delivered'), await kit.ended('staff', 'delivered')];
    await kit.correct(made, 'on_the_way');
    const endOfOther = await kit.presentEndOf(other);
    const insert = (endId: string) =>
      kit.api().sql(
        `INSERT INTO parcel_end_correction ("id", "businessId", "storeId", "parcelId", "endId", "to", "source", "correctedAt")
         SELECT id + 1, "businessId", "storeId", "parcelId", $2, "to", "source", now()
         FROM parcel_end_correction WHERE "parcelId" = $1`,
        [made.parcelId, endId],
      );
    const [corrected] = await kit.correctionsOf(made);

    await expect(insert(String(corrected?.['endId']))).rejects.toMatchObject({ driverError: { code: '23505' } });
    await expect(insert(endOfOther)).rejects.toMatchObject({ driverError: { code: '23503' } });
  });
});
