import { type CodOrderState, type ParcelEventOutcome, toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { ApplyParcelEventService, type ApplyParcelEventPorts } from '../../application/apply-parcel-event.service';
import { LossOutsideItsOwnActionError } from '../../domain/errors';
import type { TrackedParcel } from '../../domain/ports/apply-parcel-event.port';

const SCOPE = { businessId: toBusinessId('9') };
const NOW = new Date('2026-12-28T12:00:00Z');
const LOST_AT = new Date('2026-12-28T10:00:00Z');
const PARCEL: TrackedParcel = {
  id: '5',
  storeId: '2',
  codOrderId: '3',
  orderId: '4',
  carrierAccountId: '6',
  state: 'dispatched',
  trackingStatus: 'in-transit',
  fulfilmentId: '8',
  dispatchedAt: new Date('2026-12-27T10:00:00Z'),
  lastEventAt: null,
  rawStatus: 'En route',
  carrierDeletedAt: null,
  disputedAt: null,
};
const LOSS = { parcelId: PARCEL.id, reason: 'Stolen from the van', lostAt: LOST_AT, actorId: 11 };

interface Known {
  readonly parcel?: Partial<TrackedParcel>;
  readonly status?: CodOrderState;
  readonly isAsked?: boolean;
}

function world({ parcel: change, status = 'Shipped', isAsked = false }: Known = {}) {
  const parcel = { ...PARCEL, ...change };
  const wrote = {
    record: vi.fn(() => Promise.resolve('700')),
    copy: vi.fn(() => Promise.resolve()),
    finish: vi.fn(() => Promise.resolve()),
    update: vi.fn(() => Promise.resolve()),
    append: vi.fn(() => Promise.resolve()),
    claim: vi.fn(() => Promise.resolve(true)),
    statusChanged: vi.fn(() => Promise.resolve()),
    markedLost: vi.fn(() => Promise.resolve()),
  };
  const ports: ApplyParcelEventPorts = {
    transactions: { run: (scope, work) => work(scope) },
    parcels: { find: () => Promise.resolve(parcel), lock: () => Promise.resolve(parcel), update: wrote.update },
    accounts: { of: () => Promise.resolve({ manualStatus: false, loginRefused: false, accountDeleted: false }) },
    actions: { hasOpenChange: () => Promise.resolve(isAsked) },
    orders: {
      lock: () => Promise.resolve(),
      statusOf: () => Promise.resolve(status),
      copy: wrote.copy,
      finish: wrote.finish,
    },
    history: { claim: wrote.claim, append: wrote.append },
    ends: { record: wrote.record },
    recordedEnds: { presentOf: () => Promise.resolve(null) },
    events: { statusChanged: wrote.statusChanged },
    activity: { markedLost: wrote.markedLost },
    signals: { applying: (_ref, work) => work() },
    now: () => NOW,
  };
  return { service: new ApplyParcelEventService(ports), wrote };
}

describe('marking a parcel lost', () => {
  it.each(['Shipped', 'Cancelled'] as const)(
    'records one end with its reason for a %s order, whatever its carrier reports',
    async (status) => {
      const { service, wrote } = world({ status });

      expect(await service.markLost(SCOPE, LOSS)).toBe('applied');

      expect(wrote.record).toHaveBeenCalledExactlyOnceWith(SCOPE, {
        parcelId: PARCEL.id,
        storeId: PARCEL.storeId,
        codOrderId: PARCEL.codOrderId,
        end: 'lost',
        endedAt: LOST_AT,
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
