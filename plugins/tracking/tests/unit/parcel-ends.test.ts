import type { ParcelEnd } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { ParcelEventInput } from '../../domain/ports/apply-parcel-event.port';
import { eventWorld as world, heardRow, type Known, NOW, PARCEL, recordedEnd, SCOPE } from '../fixtures/event-world';

const AT = new Date('2026-12-28T10:00:00Z');
const END_ID = '700';
const HEARD: ParcelEventInput = {
  parcelId: PARCEL.id,
  eventKey: 'heard',
  occurredAt: AT,
  status: 'delivered',
  rawStatus: 'Livré',
  source: 'carrier',
};

describe('the end of a parcel', () => {
  it.each([
    ['delivered', 'carrier', { rawStatus: 'Livré', actorId: null }, { deliveredAt: AT }],
    ['returned', 'carrier', { rawStatus: 'Retourné', actorId: null }, { returnedAt: AT }],
    ['delivered', 'staff', { rawStatus: null, actorId: 11 }, { deliveredAt: AT }],
    ['returned', 'staff', { rawStatus: null, actorId: 11 }, { returnedAt: AT }],
  ] as const)('%s by %s is recorded and named by the event and the order', async (status, source, said, dated) => {
    const {
      service,
      wrote: { record, copy, statusChanged },
    } = world({ carrier: { manualStatus: true } });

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
          recordedAt: NOW,
          source,
          reason: null,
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
    const {
      service,
      wrote: { record, copy, statusChanged },
    } = world();

    await service.apply(SCOPE, { ...HEARD, status: 'out-for-delivery' });

    expect(record).not.toHaveBeenCalled();
    expect(copy.mock.calls[0]).not.toContainEqual(expect.objectContaining({ endId: expect.anything() as unknown }));
    expect(statusChanged).toHaveBeenCalledExactlyOnceWith(SCOPE, expect.objectContaining({ endId: null }));
  });
});

describe("the carrier's word against a recorded end", () => {
  const earlier = new Date('2026-12-28T09:00:00Z');
  const ended = (end: ParcelEnd, known: Known = {}): Known => ({
    ...known,
    parcel: { trackingStatus: end, lastEventAt: earlier, ...known.parcel },
  });
  const byStaff = ended('delivered', { ends: [recordedEnd('staff')] });
  const byCarrier = ended('delivered', {
    parcel: { rawStatus: 'Livré' },
    ends: [recordedEnd('carrier')],
    history: [heardRow({ status: 'delivered', rawStatus: 'Livré', occurredAt: earlier })],
  });
  const RETURNED = { ...HEARD, status: 'returned', rawStatus: 'Retourné' } as const;

  it('corrects an end that staff said, by itself, and records its own', async () => {
    const { service, wrote, parcelNow } = world(byStaff);

    expect(await service.apply(SCOPE, RETURNED)).toBe('corrected');

    expect(wrote.correct).toHaveBeenCalledExactlyOnceWith(
      SCOPE,
      expect.objectContaining({ endId: '600', to: 'returned', source: 'carrier', actorId: null, note: null }),
    );
    expect(wrote.record).toHaveBeenCalledExactlyOnceWith(
      SCOPE,
      expect.objectContaining({ end: 'returned', source: 'carrier', rawStatus: 'Retourné', endedAt: AT }),
    );
    expect(wrote.settle.mock.calls[0]?.[1]).toMatchObject({ to: 'returned', reverseReturnIds: [], staff: null });
    expect(wrote.corrected).not.toHaveBeenCalled();
    expect(parcelNow()).toMatchObject({ trackingStatus: 'returned', disputedAt: null, rawStatus: 'Retourné' });
  });

  it('only warns when a return that staff processed says otherwise', async () => {
    const processed = { id: '1', kind: 'after-delivery', restock: 1, damaged: 0, missing: 0 } as const;
    const { service, wrote, parcelNow } = world({ ...byStaff, contradicted: [processed] });

    expect(await service.apply(SCOPE, RETURNED)).toBe('after-terminal');

    expect(wrote.correct).not.toHaveBeenCalled();
    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', disputedAt: AT, rawStatus: 'Retourné' });
  });

  it('only warns when staff recorded what the buyer kept of the parcel (D6613)', async () => {
    const { service, wrote, parcelNow } = world({ ...byStaff, isPartlyAccepted: true });

    expect(await service.apply(SCOPE, RETURNED)).toBe('after-terminal');

    expect(wrote.correct).not.toHaveBeenCalled();
    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', disputedAt: AT });
  });

  it.each([
    ['another end', RETURNED],
    ['that it moves', { ...HEARD, status: 'in-transit', rawStatus: 'En route' } as const],
  ])('only warns when the carrier told the end itself and now says %s', async (_case, event) => {
    const { service, wrote, parcelNow } = world(byCarrier);

    expect(await service.apply(SCOPE, event)).toBe('after-terminal');

    expect(wrote.correct).not.toHaveBeenCalled();
    expect(wrote.record).not.toHaveBeenCalled();
    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', disputedAt: AT, rawStatus: event.rawStatus });
  });

  it('warns on a later scan after an end staff said, and takes the warning back once the carrier agrees', async () => {
    const { service, parcelNow } = world(byStaff);

    await service.apply(SCOPE, { ...HEARD, eventKey: 'moving', status: 'in-transit', rawStatus: 'En route' });
    const warned = parcelNow().disputedAt;
    await service.apply(SCOPE, { ...HEARD, occurredAt: new Date('2026-12-28T11:00:00Z') });

    expect([warned, parcelNow().disputedAt]).toEqual([AT, null]);
    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', rawStatus: 'Livré' });
  });

  it('keeps a newer word it does not know, and moves nothing', async () => {
    const { service, wrote, history, parcelNow } = world(byCarrier);

    await service.apply(SCOPE, { ...HEARD, status: null, rawStatus: 'Encaissé' });

    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', disputedAt: null, rawStatus: 'Encaissé' });
    expect(wrote.copy).toHaveBeenCalledExactlyOnceWith(SCOPE, PARCEL.codOrderId, { rawTrackingStatus: 'Encaissé' });
    expect(history.at(-1)).toMatchObject({ status: null, rawStatus: 'Encaissé', occurredAt: AT });
    expect(wrote.statusChanged).not.toHaveBeenCalled();
  });

  it.each([
    ['a word dated before its present one', { occurredAt: new Date('2026-12-28T08:00:00Z') }, 1, ['unknownChecks']],
    ['its present word again', { status: 'delivered', rawStatus: 'Livré', occurredAt: earlier }, 0, ['unknownChecks']],
    [
      'its present word as what it is now',
      { status: 'delivered', rawStatus: 'Livré', isCurrent: true },
      0,
      ['unknownChecks'],
    ],
  ] as const)('changes nothing on %s but when the carrier was heard', async (_case, said, rows, heard) => {
    const { service, wrote, history } = world(byCarrier);
    const before = history.length;

    await service.apply(SCOPE, { ...RETURNED, ...said });

    const written = wrote.update.mock.calls.flatMap(([, , patch]) => Object.keys(patch));
    expect(written.filter((name) => !(heard as readonly string[]).includes(name))).toEqual([]);
    expect(wrote.copy).not.toHaveBeenCalled();
    expect(history.length - before).toBe(rows);
  });

  it('records the end an older version left out, from its history, before it corrects it', async () => {
    const history = [
      heardRow({ status: 'in-transit' }),
      heardRow({ status: 'delivered', kind: 'note', note: 'Handed over' }),
      heardRow({ rawStatus: 'Mystère' }),
      heardRow({ status: 'delivered', source: 'staff', actorId: 11, recordedAt: earlier }),
    ];
    const { service, wrote, signals } = world(ended('delivered', { history }));

    expect(await service.apply(SCOPE, RETURNED)).toBe('corrected');

    expect(wrote.record.mock.calls.map(([, end]) => end)).toMatchObject([
      { end: 'delivered', source: 'staff', actorId: 11, stageBefore: 'in-transit', recordedAt: earlier },
      { end: 'returned', source: 'carrier', stageBefore: 'in-transit', recordedAt: NOW },
    ]);
    expect(wrote.copy.mock.calls[0]).toEqual([SCOPE, PARCEL.codOrderId, { endId: END_ID }]);
    expect(signals.endFromHistory).toHaveBeenCalledExactlyOnceWith(
      { businessId: SCOPE.businessId, parcelId: PARCEL.id },
      'recorded',
    );
  });

  it('puts a parcel that ended straight after its dispatch back at the desk', async () => {
    const history = [heardRow({ status: 'delivered', source: 'staff' })];
    const { service, wrote } = world(ended('delivered', { history }));

    await service.apply(SCOPE, RETURNED);

    expect(wrote.record.mock.calls[0]?.[1]).toMatchObject({ stageBefore: 'to-desk' });
  });

  it('warns on an ended parcel whose history does not tell its end, and goes on', async () => {
    const { service, wrote, signals, parcelNow } = world(ended('delivered'));

    expect(await service.apply(SCOPE, RETURNED)).toBe('after-terminal');

    expect(wrote.record).not.toHaveBeenCalled();
    expect(parcelNow().disputedAt).toEqual(AT);
    expect(signals.endFromHistory).toHaveBeenCalledExactlyOnceWith(
      { businessId: SCOPE.businessId, parcelId: PARCEL.id },
      'unknown',
    );
  });
});
