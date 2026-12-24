import type { ParcelStatusEvent } from '@cod/shared';
import { PARCEL_ACTION_ERROR_CODES, TRACKING_ACTION_CODES as A, TRACKING_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { trackingActionsKit } from './parcel-actions-kit';

const suite = dispatchSuite(977, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...trackingActionsKit(suite, dispatching) };

describe('validating parcels (P5.S2)', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each(['finds', 'idempotent'] as const)('sends a waiting parcel to the desk once (%s)', async (kind) => {
    // Arrange
    const { id, order, parcelId } = await kit.dispatched(kind, true);

    // Act
    const { results } = await kit.asked('validate', id);
    if (kind === 'finds') await kit.run(parcelId);
    const again = await kit.asked('validate', id);

    // Assert
    expect(results).toEqual([{ id, status: kind === 'finds' ? 'open' : 'done' }]);
    expect(again.results).toEqual([{ id, status: 'failed', code: A.STAGE_NOT_ELIGIBLE }]);
    expect(await kit.historyOf(parcelId)).toEqual(['to-desk']);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Shipped', trackingStatus: 'to-desk' });
  });

  it('moves only the parcels the carrier validated, in one call per account', async () => {
    // Arrange
    const first = await kit.dispatched('finds', true);
    const second = await kit.dispatched('finds', true);
    await kit.api().sql('UPDATE parcel SET "carrierAccountId" = $1 WHERE id = $2', [first.accountId, second.parcelId]);
    const { trackingNumber } = await kit.rowOf(first.parcelId);
    kit.carrier.validate = () => Promise.resolve([String(trackingNumber)]);

    // Act
    const { batchId } = await kit.asked('validate', first.id, second.id);
    await kit.run(first.parcelId);

    // Assert
    const { results } = (await kit.poll(batchId)).body as { results: object[] };
    expect(results).toHaveLength(2);
    expect(results).toEqual(
      expect.arrayContaining([
        { id: first.id, status: 'done' },
        { id: second.id, status: 'refused', code: A.VALIDATION_REFUSED },
      ]),
    );
    expect(kit.carrier.asked).toEqual(['validate']);
    expect(await kit.orderRowOf(second.order)).toMatchObject({ trackingStatus: 'awaiting-validation' });
  });

  it('keeps a stage the carrier reported while it was asked', async () => {
    // Arrange
    const { id, order, parcelId } = await kit.dispatched('finds', true);
    kit.carrier.validate = async (parcels) => {
      await kit.hear(parcelId, 'in-transit');
      return parcels.map(({ trackingNumber }) => trackingNumber);
    };
    await kit.asked('validate', id);

    // Act
    await kit.run(parcelId);

    // Assert
    expect(await kit.actionOf(parcelId)).toMatchObject({ status: 'done' });
    expect(await kit.historyOf(parcelId)).toEqual(['in-transit']);
    expect(await kit.orderRowOf(order)).toMatchObject({ trackingStatus: 'in-transit' });
  });
});

describe('refreshing parcels (P5.S2)', { timeout: TEST_TIMEOUT_MS }, () => {
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

  /** The carrier tells these of every parcel it is asked about. */
  const tells = (...events: Partial<ParcelStatusEvent>[]) => {
    kit.carrier.statuses = (parcels) =>
      Promise.resolve(
        parcels.flatMap(({ trackingNumber }) =>
          events.map((event, index) => ({
            trackingNumber,
            status: null,
            rawStatus: `raw ${String(index)}`,
            occurredAt: minutesAgo(1),
            eventKey: `told-${String(index)}`,
            ...event,
          })),
        ),
      );
  };

  it('applies what the carrier tells in the order it happened, once, and leaves out an event with no date', async () => {
    // Arrange
    const { id, order, parcelId } = await kit.dispatched();
    tells(
      { status: 'in-transit', occurredAt: minutesAgo(1) },
      { status: 'in-desk', occurredAt: minutesAgo(5) },
      { status: 'delivered', occurredAt: 'yesterday' },
    );

    // Act
    for (let round = 0; round < 2; round += 1) {
      await kit.asked('refresh', id);
      await kit.run(parcelId);
    }

    // Assert
    expect(await kit.historyOf(parcelId)).toEqual(['in-desk', 'in-transit']);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Shipped', trackingStatus: 'in-transit' });
    expect(await kit.actionsOf(parcelId)).toMatchObject([{ status: 'done' }, { status: 'done' }]);
  });

  it('does not call a parcel refreshed when the carrier left it out of its answer', async () => {
    const { id, parcelId } = await kit.dispatched();
    tells();

    await kit.asked('refresh', id);
    await kit.run(parcelId);

    expect(await kit.actionsOf(parcelId)).toMatchObject([
      { status: 'failed', code: PARCEL_ACTION_ERROR_CODES.NO_ANSWER },
    ]);
  });

  it('neither waits for an open cancel nor holds one up, nor a member', async () => {
    // Arrange
    const cancelled = await kit.dispatched();
    const moved = await kit.dispatched();

    // Act
    const refreshes = await kit.asked('refresh', cancelled.id, moved.id);
    const cancel = await kit.asked('undispatch', cancelled.id);
    const patched = await kit.api().rest('PATCH', `/orders/tracking/${moved.id}`, { trackingStatus: 'in-desk' });

    // Assert
    expect(refreshes.results.map(({ status }) => status)).toEqual(['open', 'open']);
    expect(cancel.results).toEqual([{ id: cancelled.id, status: 'open' }]);
    expect(patched.status).toBe(200);
  });

  it('answers at once for a finished parcel and for a carrier that tells nothing', async () => {
    // Arrange
    const finished = await kit.dispatched();
    await kit.hear(finished.parcelId, 'delivered');
    const silent = await kit.dispatched('idempotent');

    // Act
    const answer = await kit.asked('refresh', finished.id, silent.id);

    // Assert
    expect(answer).toEqual({
      batchId: null,
      results: [
        { id: finished.id, status: 'failed', code: C.PARCEL_FINISHED },
        { id: silent.id, status: 'failed', code: A.NOT_SUPPORTED },
      ],
    });
  });
});
