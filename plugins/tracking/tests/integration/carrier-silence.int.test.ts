import { BUSINESS_TIME_ZONE, CARRIER_SILENCE_DAYS, dayOf, TRACKING_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { correctEndKit } from './correct-end-kit';

const suite = dispatchSuite(939, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...correctEndKit(suite, dispatching) };
const { silentFor } = kit;

const codeOf = ({ status, body }: Awaited<ReturnType<typeof kit.send>>) => [status, body['code']];

describe('an end whose carrier went silent', { timeout: TEST_TIMEOUT_MS }, () => {
  it('waits for as many silent days as the business chose, and only the business that chose them', async () => {
    const [a, b] = [suite.fixtures.a, suite.fixtures.b];
    const choose = (carrierSilenceDays: number | null) =>
      kit
        .api()
        .rest('PUT', '/order-settings', { requireCancelReason: false, useLabelStatuses: false, carrierSilenceDays });
    const made = await kit.ended('carrier', 'delivered');
    await silentFor(made, CARRIER_SILENCE_DAYS.min);
    await kit.api().asOwner(b);
    await choose(CARRIER_SILENCE_DAYS.min);
    await kit.api().asOwner(a);
    const [waiting, refused] = [
      await kit.detailOf(made),
      await kit.correct(made, 'on_the_way', { reason: 'Never came' }),
    ];

    await choose(CARRIER_SILENCE_DAYS.min);
    const seen = await kit.detailOf(made);
    const allowed = await kit.correct(made, 'on_the_way', { reason: 'Never came' });
    await choose(null);

    const possible = dayOf(
      new Date(Date.now() + (CARRIER_SILENCE_DAYS.default - CARRIER_SILENCE_DAYS.min) * 86_400_000),
      BUSINESS_TIME_ZONE,
    );
    expect(waiting['end']).toMatchObject({ correction: null, correctableFrom: possible });
    expect(codeOf(refused)).toEqual([409, C.END_IS_THE_CARRIERS]);
    expect(seen['end']).toMatchObject({ correction: 'with-reason', correctableFrom: null });
    expect(allowed.status).toBe(201);
  });

  it('refuses a correction when the carrier is heard again just before it', async () => {
    const made = await kit.ended('carrier', 'delivered');
    await silentFor(made, 14);
    const report = () => kit.hear(made.parcelId, { status: null, rawStatus: 'Encaissé', eventKey: 'again' });
    const endId = await kit.presentEndOf(made);
    const ask = () => kit.send(made.order.codOrderId, { endId, to: 'on_the_way', reason: 'Never came' });

    const [, answer] = (await kit.atOnce<unknown>(made, [report, ask])) as [unknown, Awaited<ReturnType<typeof ask>>];

    expect(codeOf(answer)).toEqual([409, C.END_IS_THE_CARRIERS]);
    expect(await kit.correctionsOf(made)).toEqual([]);
  });

  it('only disputes an end by which staff corrected the carrier, and staff may adopt it', async () => {
    const made = await kit.ended('carrier', 'returned');
    await silentFor(made, 14);
    await kit.correct(made, 'delivered', { reason: 'The buyer has it' });

    const heard = await kit.hear(made.parcelId, { status: 'returned', rawStatus: 'Retour reçu', eventKey: 'later' });
    const seen = await kit.detailOf(made);
    const adopted = await kit.correct(made, 'returned');

    expect(heard).toBe('after-terminal');
    expect(seen).toMatchObject({ trackingStatus: 'delivered', rawTrackingStatus: 'Retour reçu' });
    expect(seen['end']).toMatchObject({ isDisputed: true, correction: 'free' });
    expect(adopted.status).toBe(201);
    expect(await kit.standingOf(made)).toMatchObject({ status: 'Returned', dates: ['returnedAt', 'endId'] });
  });
});
