import { TRACKING_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { ParcelEventInput } from '../../domain/ports/apply-parcel-event.port';
import { eventWorld, heardRow, type Known, PARCEL, recordedEnd, SCOPE } from '../fixtures/event-world';

const at = (time: string): Date => new Date(`2026-12-28T${time}:00Z`);
const carrier = { readsAsPartlyAccepted: (word: string) => word === 'Partiel' };
const PARTIAL: ParcelEventInput = {
  ...{ parcelId: PARCEL.id, eventKey: 'partial', source: 'carrier' },
  ...{ status: null, rawStatus: 'Partiel', occurredAt: at('09:00') },
};
const word = (status: ParcelEventInput['status'], rawStatus: string, time: string): ParcelEventInput => ({
  ...PARTIAL,
  ...{ status, rawStatus, eventKey: `${rawStatus} ${time}`, occurredAt: at(time) },
});
const byStaff = (status: 'delivered' | 'returned' | 'in-transit'): ParcelEventInput => ({
  ...{ parcelId: PARCEL.id, eventKey: `staff-${status}`, source: 'staff', actorId: 11 },
  ...{ status, rawStatus: null, occurredAt: at('10:00') },
});
const RETURNED = word('returned', 'Retour remis', '11:00');

describe("a carrier's word that the buyer kept only part", () => {
  it.each([
    ['its history', {}],
    ['a poll of where it is now', { isCurrent: true }],
  ] as const)('is kept from %s and moves nothing', async (_case, how) => {
    const { service, wrote, history, parcelNow } = eventWorld({ carrier });

    expect(await service.apply(SCOPE, { ...PARTIAL, ...how })).toBe('raw-only');

    expect(parcelNow()).toMatchObject({ trackingStatus: 'in-transit', rawStatus: 'Partiel' });
    expect(wrote.copy.mock.calls).toEqual([[SCOPE, PARCEL.codOrderId, { rawTrackingStatus: 'Partiel' }]]);
    expect(history).toHaveLength(1);
    expect(wrote.statusChanged).not.toHaveBeenCalled();
  });

  it('lets staff mark the parcel delivered, and nothing else', async () => {
    const { service, parcelNow } = eventWorld({ carrier });
    await service.apply(SCOPE, PARTIAL);

    const outcomes = [
      await service.apply(SCOPE, byStaff('returned')),
      await service.apply(SCOPE, byStaff('in-transit')),
      await service.apply(SCOPE, byStaff('delivered')),
    ];

    expect(outcomes).toEqual(['not-manual', 'not-manual', 'applied']);
    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', rawStatus: 'Partiel' });
  });

  it('lets staff do so no more once the carrier says another word', async () => {
    const { service } = eventWorld({ carrier });
    await service.apply(SCOPE, PARTIAL);
    await service.apply(SCOPE, word('out-for-delivery', 'En livraison', '09:30'));

    expect(await service.apply(SCOPE, byStaff('delivered'))).toBe('not-manual');
  });

  it('gives staff nothing when another carrier says it', async () => {
    const { service } = eventWorld();
    await service.apply(SCOPE, PARTIAL);

    expect(await service.apply(SCOPE, byStaff('delivered'))).toBe('not-manual');
  });

  it('is followed by the word that ends the parcel', async () => {
    const { service, parcelNow } = eventWorld({ carrier });
    await service.apply(SCOPE, PARTIAL);

    expect(await service.apply(SCOPE, word('delivered', 'Livrée', '10:00'))).toBe('applied');

    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', rawStatus: 'Livrée' });
  });
});

describe('a word dated before the present one', () => {
  const heard = (rawStatus: string): Known => ({
    carrier,
    parcel: { rawStatus },
    history: [heardRow({ rawStatus, occurredAt: at('10:00') })],
  });

  it('goes into the history only', async () => {
    const { service, wrote, history, parcelNow } = eventWorld(heard('En litige'));

    expect(await service.apply(SCOPE, PARTIAL)).toBe('raw-only');

    expect(history.at(-1)).toMatchObject({ rawStatus: 'Partiel', occurredAt: at('09:00') });
    expect(parcelNow().rawStatus).toBe('En litige');
    expect(wrote.copy).not.toHaveBeenCalled();
  });

  it.each([
    ['another stage', 'out-for-delivery', 'applied'],
    ['the same stage', 'in-transit', 'unchanged'],
  ] as const)('may tell %s, and the present word stays', async (_case, status, outcome) => {
    const { service, wrote, parcelNow } = eventWorld(heard('Partiel'));

    expect(await service.apply(SCOPE, word(status, 'En route', '09:00'))).toBe(outcome);

    expect(parcelNow()).toMatchObject({ trackingStatus: status, rawStatus: 'Partiel' });
    expect(wrote.copy.mock.calls.filter(([, , copy]) => 'rawTrackingStatus' in copy)).toEqual([]);
  });
});

describe("a carrier's back-dated end", () => {
  it('is the present word, though the carrier dated another word after it', async () => {
    const { service, wrote, parcelNow } = eventWorld({
      ...{ carrier, parcel: { rawStatus: 'Partiel' } },
      history: [heardRow({ rawStatus: 'Partiel', occurredAt: at('10:00') })],
    });

    expect(await service.apply(SCOPE, word('delivered', 'Livrée', '09:00'))).toBe('applied');

    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', rawStatus: 'Livrée' });
    expect(wrote.copy).toHaveBeenCalledWith(
      SCOPE,
      PARCEL.codOrderId,
      expect.objectContaining({ rawTrackingStatus: 'Livrée' }),
    );
  });
});

describe('when the carrier last spoke', () => {
  const returnedByStaff: Known = { parcel: { trackingStatus: 'returned' }, ends: [recordedEnd('staff')] };

  it.each<[string, Known, ParcelEventInput, number]>([
    ['a word on the way', {}, PARTIAL, 1],
    ['a word after the end', returnedByStaff, PARTIAL, 1],
    ['the word it has already', { parcel: { rawStatus: 'Partiel' } }, { ...PARTIAL, isCurrent: true }, 0],
    ['what a member says', { carrier: { manualStatus: true } }, byStaff('in-transit'), 0],
  ])('is read at most once for %s', async (_case, known, event, reads) => {
    const { service, lastSaidAt } = eventWorld(known);

    await service.apply(SCOPE, event);

    expect(lastSaidAt).toHaveBeenCalledTimes(reads);
  });
});

describe('an end the carrier told after its partial word', () => {
  const ask = (reason: string | null) => ({
    ...({ codOrderId: PARCEL.codOrderId, endId: '700', to: 'delivered', actorId: 11 } as const),
    ...{ reason, lostAt: null, reverseReturnIds: [] },
  });
  const cameBack = async (known: Known) => {
    const given = eventWorld(known);
    await given.service.apply(SCOPE, PARTIAL);
    expect(await given.service.apply(SCOPE, RETURNED)).toBe('applied');
    expect(given.parcelNow()).toMatchObject({ trackingStatus: 'returned', rawStatus: 'Retour remis' });
    return given;
  };

  it('is corrected by staff at once, with a reason', async () => {
    const { correcting, parcelNow, wrote } = await cameBack({ carrier });

    await expect(correcting.correct(SCOPE, ask(null))).rejects.toMatchObject({
      code: TRACKING_ERROR_CODES.CORRECTION_REASON_REQUIRED,
    });
    expect(wrote.correct).not.toHaveBeenCalled();
    await correcting.correct(SCOPE, ask('The buyer kept two of three'));

    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', disputedAt: null });
  });

  it('keeps the usual wait when another carrier said that word', async () => {
    const { correcting, wrote } = await cameBack({});

    await expect(correcting.correct(SCOPE, ask('I say so'))).rejects.toMatchObject({
      code: TRACKING_ERROR_CODES.END_IS_THE_CARRIERS,
    });
    expect(wrote.correct).not.toHaveBeenCalled();
  });
});

describe('a repeated poll of a parcel that ended', () => {
  it.each([
    ['a word we do not map', null, 'Partiel'],
    ['a mapped word', 'returning', 'Retour'],
  ] as const)('adds no row for %s', async (_case, status, rawStatus) => {
    const { service, history, parcelNow } = eventWorld({
      ...{ carrier, parcel: { trackingStatus: 'delivered', lastEventAt: at('08:00') } },
      ends: [recordedEnd('carrier', { endedAt: at('08:00') })],
    });
    const poll = (time: string) => service.apply(SCOPE, { ...word(status, rawStatus, time), isCurrent: true });

    const outcomes = [await poll('09:00'), await poll('09:30'), await poll('10:00')];

    expect(outcomes).toEqual(['after-terminal', 'unchanged', 'unchanged']);
    expect(history).toHaveLength(1);
    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', rawStatus });
  });
});

describe('"returned" after the carrier said that the buyer kept part', () => {
  const delivered: Known = {
    carrier,
    parcel: { trackingStatus: 'delivered', rawStatus: 'Partiel', lastEventAt: at('10:00') },
    ends: [recordedEnd('staff', { endedAt: at('10:00') })],
    history: [heardRow({ rawStatus: 'Partiel', occurredAt: at('09:00') })],
  };

  it('only disputes the end staff said', async () => {
    const { service, wrote, parcelNow } = eventWorld(delivered);

    expect(await service.apply(SCOPE, RETURNED)).toBe('after-terminal');

    expect(wrote.correct).not.toHaveBeenCalled();
    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', disputedAt: at('11:00') });
  });

  it('only disputes it also when another word came between', async () => {
    const { service, wrote, parcelNow } = eventWorld(delivered);

    await service.apply(SCOPE, word('returning', 'Retour', '10:30'));
    await service.apply(SCOPE, RETURNED);

    expect(wrote.correct).not.toHaveBeenCalled();
    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', rawStatus: 'Retour remis' });
  });

  it('only disputes it when the word, though dated earlier, was heard after an earlier end was corrected', async () => {
    const { service, wrote, parcelNow } = eventWorld({
      ...delivered,
      parcel: { ...delivered.parcel, rawStatus: 'En livraison' },
      ends: [recordedEnd('staff', { id: '599', endedAt: at('09:30') }), recordedEnd('staff', { endedAt: at('10:00') })],
      ...{ corrected: ['599'], correctedAt: at('09:45') },
      history: [heardRow({ rawStatus: 'Partiel', occurredAt: at('09:00'), recordedAt: at('09:50') })],
    });

    expect(await service.apply(SCOPE, RETURNED)).toBe('after-terminal');

    expect(wrote.correct).not.toHaveBeenCalled();
    expect(parcelNow()).toMatchObject({ trackingStatus: 'delivered', disputedAt: at('11:00') });
  });

  it.each<[string, Known]>([
    ['another carrier said the word', { ...delivered, carrier: {} }],
    [
      'the word was heard before staff corrected an earlier end',
      {
        ...delivered,
        parcel: { ...delivered.parcel, rawStatus: 'En livraison' },
        ends: [
          recordedEnd('staff', { id: '599', endedAt: at('09:30') }),
          recordedEnd('staff', { endedAt: at('10:00') }),
        ],
        ...{ corrected: ['599'], correctedAt: at('09:45') },
      },
    ],
  ])('corrects it by itself when %s', async (_case, known) => {
    const { service, parcelNow } = eventWorld(known);

    expect(await service.apply(SCOPE, RETURNED)).toBe('corrected');

    expect(parcelNow()).toMatchObject({ trackingStatus: 'returned' });
  });
});
