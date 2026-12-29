import { type ParcelEventOutcome, type ParcelStatusEvent, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierEventsService, ParcelNotReadyError } from '../../application/carrier-events.service';

const scope = { businessId: toBusinessId('9') };

const event = (trackingNumber: string, eventKey: string, day: number): ParcelStatusEvent => ({
  trackingNumber,
  eventKey,
  status: 'in-transit',
  rawStatus: 'Transfert',
  occurredAt: `2026-12-${String(day)}T10:00:00Z`,
});

/** The service over two parcels, `T-10` of order 10 and `T-9` of order 9; `log` is what it did, in order. */
function world(outcome: ParcelEventOutcome = 'applied') {
  const log: string[] = [];
  const parcels = ['10', '9'].map((orderId) => ({ id: `p${orderId}`, orderId, trackingNumber: `T-${orderId}` }));
  const service = new CarrierEventsService({
    transactions: { run: (tx, work) => work(tx) },
    parcels: {
      ofTracking: (_scope, accountId, numbers) => {
        log.push(`find ${accountId}`);
        return Promise.resolve(parcels.filter(({ trackingNumber }) => numbers.includes(trackingNumber)) as never);
      },
    },
    orders: {
      lockWithOriginals: (_scope, locked) =>
        Promise.resolve(void log.push(`lock ${locked.map(({ orderId }) => orderId).join()}`)),
    },
    events: {
      apply: (_scope, { parcelId, eventKey }) => {
        log.push(`apply ${parcelId} ${eventKey}`);
        return Promise.resolve(outcome);
      },
    },
    signals: { eventsRejected: ({ parcelId, count }) => void log.push(`rejected ${parcelId} ${String(count)}`) },
  });
  return { service, log };
}

describe('the events a carrier reports for an account', () => {
  it('locks every order at once first, then applies each parcel its events, oldest first', async () => {
    // Arrange
    const { service, log } = world();

    // Act
    const known = await service.apply(scope, '7', [
      event('T-10', 'b', 22),
      event('T-9', 'c', 21),
      event('T-10', 'a', 20),
    ]);

    // Assert
    expect(known).toBe(3);
    expect(log).toEqual(['find 7', 'lock 9,10', 'apply p9 c', 'apply p10 a', 'apply p10 b']);
  });

  it('skips a number the account has no parcel for, and reports an event without a time', async () => {
    // Arrange
    const { service, log } = world();
    const undated = { ...event('T-9', 'x', 20), occurredAt: 'yesterday' };

    // Act
    const known = await service.apply(scope, '7', [event('elsewhere', 'a', 20), undated]);

    // Assert
    expect(known).toBe(0);
    expect(log).toEqual(['find 7', 'lock 9', 'rejected p9 1']);
  });

  it('throws while the parcel is still being dispatched, so the events are heard again', async () => {
    const { service } = world('busy');

    await expect(service.apply(scope, '7', [event('T-9', 'a', 20)])).rejects.toBeInstanceOf(ParcelNotReadyError);
  });
});
