import { type ParcelEnd, type ParcelEventSource, toBusinessId, type TrackingStatus } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { ApplyParcelEventService, type ApplyParcelEventPorts } from '../../application/apply-parcel-event.service';
import type { ParcelEventInput, TrackedParcel } from '../../domain/ports/apply-parcel-event.port';

const SCOPE = { businessId: toBusinessId('9') };
const NOW = new Date('2026-12-28T12:00:00Z');
const AT = new Date('2026-12-28T10:00:00Z');
const END_ID = '700';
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
  rawStatus: null,
  carrierDeletedAt: null,
  disputedAt: null,
};
const HEARD: ParcelEventInput = {
  parcelId: PARCEL.id,
  eventKey: 'heard',
  occurredAt: AT,
  status: 'delivered',
  rawStatus: 'Livré',
  source: 'carrier',
};

function world(parcel: TrackedParcel, present: { source: ParcelEventSource } | null = null) {
  const record = vi.fn(() => Promise.resolve(END_ID));
  const copy = vi.fn(() => Promise.resolve());
  const statusChanged = vi.fn(() => Promise.resolve());
  const update = vi.fn(() => Promise.resolve());
  const ports: ApplyParcelEventPorts = {
    transactions: { run: (scope, work) => work(scope) },
    parcels: { find: () => Promise.resolve(parcel), lock: () => Promise.resolve(parcel), update },
    accounts: { of: () => Promise.resolve({ manualStatus: true, loginRefused: false, accountDeleted: false }) },
    actions: { hasOpenChange: () => Promise.resolve(false) },
    orders: { lock: () => Promise.resolve(), copy, finish: () => Promise.resolve() },
    history: { claim: () => Promise.resolve(true), append: () => Promise.resolve() },
    ends: { record, presentOf: () => Promise.resolve(present) },
    events: { statusChanged },
    signals: { applying: (_ref, work) => work() },
    now: () => NOW,
  };
  return { service: new ApplyParcelEventService(ports), record, copy, statusChanged, update };
}

describe('the end of a parcel', () => {
  it.each([
    ['delivered', 'carrier', { rawStatus: 'Livré', actorId: null }, { deliveredAt: AT }],
    ['returned', 'carrier', { rawStatus: 'Retourné', actorId: null }, { returnedAt: AT }],
    ['delivered', 'staff', { rawStatus: null, actorId: 11 }, { deliveredAt: AT }],
    ['returned', 'staff', { rawStatus: null, actorId: 11 }, { returnedAt: AT }],
  ] as const)('%s by %s is recorded and named by the event and the order', async (status, source, said, dated) => {
    const { service, record, copy, statusChanged } = world(PARCEL);

    const outcome = await service.apply(SCOPE, { ...HEARD, status, source, ...said });

    expect(outcome).toBe('applied');
    expect(record.mock.calls).toEqual([
      [
        SCOPE,
        {
          parcelId: PARCEL.id,
          storeId: PARCEL.storeId,
          codOrderId: PARCEL.codOrderId,
          end: status,
          endedAt: AT,
          source,
          stageBefore: 'in-transit',
          ...said,
        },
      ],
    ]);
    expect(copy).toHaveBeenCalledExactlyOnceWith(
      SCOPE,
      PARCEL.codOrderId,
      expect.objectContaining({ endId: END_ID, ...dated }),
    );
    expect(statusChanged).toHaveBeenCalledExactlyOnceWith(
      SCOPE,
      expect.objectContaining({ to: status, endId: END_ID }),
    );
  });

  it('is not recorded for a parcel that only moves on', async () => {
    const { service, record, copy, statusChanged } = world(PARCEL);

    await service.apply(SCOPE, { ...HEARD, status: 'out-for-delivery' });

    expect(record).not.toHaveBeenCalled();
    expect(copy.mock.calls[0]).not.toContainEqual(expect.objectContaining({ endId: expect.anything() as unknown }));
    expect(statusChanged).toHaveBeenCalledExactlyOnceWith(SCOPE, expect.objectContaining({ endId: null }));
  });
});

describe("the carrier's word against a recorded end", () => {
  const ended = (end: ParcelEnd): TrackedParcel => ({ ...PARCEL, trackingStatus: end, lastEventAt: AT });
  const contradicting: TrackingStatus = 'returned';

  it.each([
    ['staff', [[SCOPE, PARCEL.id, { disputedAt: AT }]]],
    ['carrier', []],
  ] as const)('disputes an end recorded by %s only when staff said it', async (source, disputes) => {
    const { service, record, update } = world(ended('delivered'), { source });

    const outcome = await service.apply(SCOPE, { ...HEARD, status: contradicting });

    expect(outcome).toBe('after-terminal');
    expect(record).not.toHaveBeenCalled();
    expect(update.mock.calls.filter((call: unknown[]) => 'disputedAt' in (call[2] as object))).toEqual(disputes);
  });

  it('fails loudly when an ended parcel has no recorded end', async () => {
    const { service } = world(ended('delivered'));

    await expect(service.apply(SCOPE, { ...HEARD, status: contradicting })).rejects.toThrow('has no recorded end');
  });
});
