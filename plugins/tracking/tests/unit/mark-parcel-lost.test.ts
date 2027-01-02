import type { ParcelEventOutcome } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { LossOutsideItsOwnActionError } from '../../domain/errors';
import { eventWorld as world, type Known, NOW, PARCEL, SCOPE } from '../fixtures/event-world';

const LOST_AT = new Date('2026-12-28T10:00:00Z');
const LOSS = { parcelId: PARCEL.id, reason: 'Stolen from the van', lostAt: LOST_AT, actorId: 11 };

describe('marking a parcel lost', () => {
  it.each(['Shipped', 'Cancelled'] as const)(
    'records one end with its reason for a %s order, whatever its carrier reports',
    async (status) => {
      const { service, wrote, signals } = world({ status });

      expect(await service.markLost(SCOPE, LOSS)).toBe('applied');

      expect(wrote.record).toHaveBeenCalledExactlyOnceWith(SCOPE, {
        parcelId: PARCEL.id,
        storeId: PARCEL.storeId,
        codOrderId: PARCEL.codOrderId,
        end: 'lost',
        endedAt: LOST_AT,
        recordedAt: NOW,
        source: 'staff',
        rawStatus: null,
        actorId: 11,
        reason: LOSS.reason,
        stageBefore: 'in-transit',
      });
      expect(wrote.copy).toHaveBeenCalledExactlyOnceWith(SCOPE, PARCEL.codOrderId, {
        trackingStatus: 'lost',
        trackingStatusSince: LOST_AT,
        lateSince: null,
        lostAt: LOST_AT,
        endId: '700',
      });
      expect(wrote.finish).toHaveBeenCalledExactlyOnceWith(SCOPE, PARCEL, 'lost', { source: 'staff', actorId: 11 });
      expect(wrote.statusChanged).toHaveBeenCalledExactlyOnceWith(
        SCOPE,
        expect.objectContaining({ from: 'in-transit', to: 'lost', endId: '700' }),
      );
      expect(wrote.markedLost).toHaveBeenCalledExactlyOnceWith(SCOPE, PARCEL);
      expect(signals.markedLost).toHaveBeenCalledOnce();
    },
  );

  it.each<[string, Known, ParcelEventOutcome]>([
    ['still being sent', { parcel: { state: 'dispatching' } }, 'busy'],
    ['taken back', { parcel: { state: 'undispatched' } }, 'inactive'],
    ['already delivered', { parcel: { trackingStatus: 'delivered' } }, 'after-terminal'],
    ['already lost', { parcel: { trackingStatus: 'lost' } }, 'after-terminal'],
    ['asked back from its carrier', { isAsked: true }, 'busy'],
    ['of a Confirmed order', { status: 'Confirmed' }, 'order-not-shipped'],
    ['of a Returned order', { status: 'Returned' }, 'order-not-shipped'],
    ['of an order marked delivered by hand', { status: 'Delivered' }, 'order-delivered'],
    ['sent after that day', { parcel: { dispatchedAt: NOW } }, 'before-dispatch'],
  ])('is refused for one %s, and nothing is written', async (_case, known, outcome) => {
    const { service, wrote } = world(known);

    expect(await service.markLost(SCOPE, LOSS)).toBe(outcome);

    for (const write of Object.values(wrote)) expect(write).not.toHaveBeenCalled();
  });

  it('is never said by an ordinary event, whoever sends it', async () => {
    const { service, wrote } = world();
    const event = { parcelId: PARCEL.id, eventKey: 'k', occurredAt: LOST_AT, status: 'lost' as never, rawStatus: null };

    for (const source of ['carrier', 'staff'] as const) {
      await expect(service.apply(SCOPE, { ...event, source })).rejects.toThrow(LossOutsideItsOwnActionError);
    }

    for (const write of Object.values(wrote)) expect(write).not.toHaveBeenCalled();
  });
});
