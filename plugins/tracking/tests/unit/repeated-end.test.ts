import type { TrackingStatus } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { endRepeated } from '../../application/parcel-end-view';
import type { ParcelEventInput } from '../../domain/ports/apply-parcel-event.port';
import { eventWorld, heardRow, NOW, PARCEL, recordedEnd, SCOPE } from '../fixtures/event-world';

const at = (time: string): Date => new Date(`2026-12-28T${time}:00Z`);
const DELIVERED_AT = at('10:00');
const reopened = {
  ends: [recordedEnd('carrier', { endedAt: DELIVERED_AT })],
  corrected: ['600'],
  parcel: { rawStatus: 'Livré', lastEventAt: at('08:00'), reopenedAt: at('10:30') },
  history: [heardRow({ status: 'delivered', rawStatus: 'Livré', occurredAt: DELIVERED_AT })],
} as const;
const again: ParcelEventInput = {
  ...{ parcelId: PARCEL.id, eventKey: 'again', source: 'carrier' },
  ...{ status: 'delivered', rawStatus: 'Livré', occurredAt: at('11:00') },
};
const word = (status: ParcelEventInput['status'], rawStatus: string, time: string): ParcelEventInput => ({
  ...again,
  ...{ status, rawStatus, eventKey: rawStatus, occurredAt: at(time) },
});
const deliver: ParcelEventInput = {
  ...{ parcelId: PARCEL.id, eventKey: 'staff', source: 'staff', actorId: 11 },
  ...{ status: 'delivered', rawStatus: null, occurredAt: NOW },
};

describe('a carrier that repeats the word of an end staff corrected', () => {
  it('raises a doubt with a newer date, ends nothing, and staff may adopt it', async () => {
    const { service, wrote, history, parcelNow } = eventWorld(reopened);

    expect(await service.apply(SCOPE, again)).toBe('unchanged');

    expect(wrote.record).not.toHaveBeenCalled();
    expect(wrote.finish).not.toHaveBeenCalled();
    expect(parcelNow()).toMatchObject({ trackingStatus: 'in-transit', disputedAt: at('11:00') });
    expect(history.at(-1)).toMatchObject({ status: 'delivered', rawStatus: 'Livré', occurredAt: at('11:00') });
    expect(await service.apply(SCOPE, deliver)).toBe('applied');
    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', disputedAt: null });
  });

  it('raises it once, however often the word comes', async () => {
    const { service, history, parcelNow } = eventWorld(reopened);

    await service.apply(SCOPE, again);
    await service.apply(SCOPE, { ...again, eventKey: 'third', occurredAt: at('11:30') });

    expect(parcelNow().disputedAt).toEqual(at('11:00'));
    expect(history).toHaveLength(2);
  });

  it('keeps the note that came with the word', async () => {
    const { service, history } = eventWorld(reopened);

    expect(await service.apply(SCOPE, { ...again, note: 'Given to the brother' })).toBe('note-only');

    expect(history).toContainEqual(expect.objectContaining({ kind: 'note', note: 'Given to the brother' }));
  });

  it.each<[string, Partial<ParcelEventInput>]>([
    ['at the time of that end', { occurredAt: DELIVERED_AT }],
    ['as what it is now', { isCurrent: true }],
  ])('raises none %s', async (_case, said) => {
    const { service, parcelNow } = eventWorld(reopened);

    expect(await service.apply(SCOPE, { ...again, ...said })).toBe('unchanged');

    expect(parcelNow().disputedAt).toBeNull();
  });

  it.each([
    ['another stage', word('out-for-delivery', 'En livraison', '10:45')],
    ['the same stage', word('in-transit', 'En transit', '10:45')],
    ['a word that is no stage', word(null, 'Colis en litige', '10:45')],
  ])('ends the parcel after %s in between', async (_case, between) => {
    const { service, parcelNow } = eventWorld(reopened);

    await service.apply(SCOPE, between);

    expect(await service.apply(SCOPE, again)).toBe('applied');
    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', disputedAt: null });
  });

  it.each([
    ['another stage', word('out-for-delivery', 'En livraison', '09:30')],
    ['the same stage', word('in-transit', 'En transit', '09:30')],
    ['a word that is no stage', word(null, 'Colis en litige', '09:30')],
  ])('still only raises a doubt after %s from before that end came late', async (_case, late) => {
    const { service, parcelNow } = eventWorld(reopened);

    await service.apply(SCOPE, late);

    expect(parcelNow()).toMatchObject({ rawStatus: 'Livré', reopenedAt: at('10:30'), lastReportedAt: null });
    expect(await service.apply(SCOPE, again)).toBe('unchanged');
    expect(parcelNow().disputedAt).toEqual(at('11:00'));
  });

  it('takes the doubt back once it says the parcel moves', async () => {
    const { service, parcelNow } = eventWorld(reopened);
    await service.apply(SCOPE, again);

    await service.apply(SCOPE, word('in-transit', 'En transit', '11:30'));

    expect(parcelNow().disputedAt).toBeNull();
  });
});

describe('the doubt a member sees', () => {
  it('is told of a parcel on its way, and belongs to the end of one that ended', () => {
    const told = (trackingStatus: TrackingStatus, disputedAt: Date | null) =>
      endRepeated({ row: { trackingStatus }, parcel: { ...PARCEL, wasPartlyAccepted: false, disputedAt } });

    expect([told('in-transit', NOW), told('in-transit', null), told('delivered', NOW)]).toEqual([true, false, false]);
  });
});

describe('a member who corrects an end twice', () => {
  const asked = { codOrderId: PARCEL.codOrderId, reason: null, lostAt: null, reverseReturnIds: [], actorId: 11 };
  const overruled = {
    ends: [recordedEnd('carrier'), recordedEnd('staff', { id: '601', end: 'returned' })],
    parcel: { trackingStatus: 'returned' },
  } as const;

  it('may still end the parcel by hand when the first one was the end the carrier told', async () => {
    const { correcting, service, parcelNow } = eventWorld({ ...overruled, corrected: ['600'] });

    await correcting.correct(SCOPE, { ...asked, endId: '601', to: 'on_the_way' });

    expect(parcelNow().reopenedAt).toEqual(NOW);
    expect(await service.apply(SCOPE, deliver)).toBe('applied');
  });

  it('leaves the end to the carrier when only staff had said one', async () => {
    const { correcting, service } = eventWorld({ ...overruled, ends: [overruled.ends[1]] });

    await correcting.correct(SCOPE, { ...asked, endId: '601', to: 'on_the_way' });

    expect(await service.apply(SCOPE, deliver)).toBe('not-manual');
  });
});
