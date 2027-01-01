import type { ParcelEventInput } from '../../domain/ports/apply-parcel-event.port';
import type { TrackingGrants } from '../../domain/ports/tracking-reads.port';
import { describe, expect, it } from 'vitest';
import { endViewOf } from '../../application/parcel-end-view';
import { correctionRuleOf } from '../../domain/end-correction';
import { eventWorld, heardRow, NOW, PARCEL, recordedEnd, REPORTING, SCOPE } from '../fixtures/event-world';

const word: ParcelEventInput = {
  ...{ parcelId: PARCEL.id, occurredAt: NOW, eventKey: 'k', source: 'carrier' },
  ...{ status: 'in-transit', rawStatus: 'En transit' },
};

describe('when a carrier last said something new of a parcel', () => {
  it.each<[string, Partial<ParcelEventInput>]>([
    ['another word', {}],
    ['a word that is no stage', { status: null, rawStatus: 'Colis en litige' }],
    ['a note with the same word', { rawStatus: 'Au bureau', note: 'Nobody answered' }],
    ['a stage without a word', { status: 'out-for-delivery', rawStatus: null }],
  ])('is the time we hear %s', async (_case, said) => {
    const given = eventWorld({ parcel: { rawStatus: 'Au bureau' } });

    await given.service.apply(SCOPE, { ...word, ...said, occurredAt: new Date('2026-12-28T08:00:00Z') });

    expect(given.parcelNow().lastReportedAt).toEqual(NOW);
  });

  it.each<[string, Partial<ParcelEventInput>]>([
    ['the carrier repeats its word', { rawStatus: 'Au bureau' }],
    ['a member moves the parcel', { source: 'staff', rawStatus: null }],
  ])('does not change when %s', async (_case, said) => {
    const given = eventWorld({ parcel: { rawStatus: 'Au bureau' }, carrier: { manualStatus: true } });

    await given.service.apply(SCOPE, { ...word, ...said });

    expect(given.parcelNow().lastReportedAt).toBeNull();
  });

  it('does not change on a word, or a note, from before the last thing it said', async () => {
    const said = heardRow({
      status: 'in-transit',
      rawStatus: 'Au bureau',
      occurredAt: new Date('2026-12-28T10:00:00Z'),
    });
    const given = eventWorld({ parcel: { rawStatus: 'Au bureau' }, history: [said] });
    const late = {
      ...word,
      status: 'to-desk',
      rawStatus: 'Ramassé',
      occurredAt: new Date('2026-12-28T09:00:00Z'),
    } as const;

    await given.service.apply(SCOPE, late);
    await given.service.apply(SCOPE, { ...late, eventKey: 'note', note: 'Nobody answered' });

    expect(given.parcelNow().lastReportedAt).toBeNull();
  });
});

describe("a member's right to correct an end the carrier told", () => {
  const end = recordedEnd('carrier', { endedAt: new Date('2026-12-20T10:00:00Z') });
  const silence = { days: 14, now: NOW };
  const ruleOf = (lastReportedAt: Date | null, parcel = {}) =>
    correctionRuleOf(end, { ...PARCEL, wasPartlyAccepted: false, lastReportedAt, ...parcel }, REPORTING, silence);

  it('says from which day it is possible, counted from the last news or else from the end', () => {
    expect([ruleOf(new Date('2026-12-21T10:00:00Z')), ruleOf(null)]).toEqual([
      { right: null, possibleFrom: '2027-01-04' },
      { right: null, possibleFrom: '2027-01-03' },
    ]);
    expect(ruleOf(new Date('2026-12-14T10:00:00Z'))).toEqual({ right: 'with-reason', possibleFrom: null });
  });

  it('is shown only to a member who may correct', () => {
    const order = { row: {}, parcel: { ...PARCEL, trackingStatus: 'delivered' }, capabilities: REPORTING } as never;
    const ends = { end, corrections: [], countedSince: [], silence };
    const viewFor = (correctEnd: boolean) => endViewOf(order, ends, { correctEnd } as TrackingGrants);

    expect(viewFor(true)).toMatchObject({ correction: null, correctableFrom: '2027-01-03' });
    expect(viewFor(false)).toMatchObject({ correction: null, correctableFrom: null });
  });

  it('calls goods coming back a dispute, but not when the buyer kept only a part', () => {
    const parcel = { ...PARCEL, trackingStatus: 'delivered', disputedAt: NOW };
    const ends = { end, corrections: [], countedSince: [], silence };
    const viewOf = (row: object) =>
      endViewOf({ row, parcel, capabilities: REPORTING } as never, ends, { correctEnd: true } as TrackingGrants);

    expect(viewOf({})).toMatchObject({ isDisputed: true, correction: 'free' });
    expect(viewOf({})).not.toHaveProperty('isRefusedPartReported');
    expect(viewOf({ isPartlyAccepted: true })).toMatchObject({
      ...{ isDisputed: false, isRefusedPartReported: true, correction: 'free' },
    });
  });
});

describe('a carrier that a member overruled', () => {
  const overruled = {
    ends: [recordedEnd('carrier'), recordedEnd('staff', { id: '601', end: 'returned' })],
    corrected: ['600'],
    parcel: { trackingStatus: 'returned', rawStatus: 'Livré', lastEventAt: new Date('2026-12-28T10:00:00Z') },
    history: [heardRow({ status: 'delivered', rawStatus: 'Livré' })],
  } as const;

  it('only disputes with a later final report, and the member may adopt it', async () => {
    const given = eventWorld(overruled);
    const said = { ...word, status: 'delivered', rawStatus: 'Livré au client' } as const;

    expect(await given.service.apply(SCOPE, said)).toBe('after-terminal');

    expect(given.wrote.correct).not.toHaveBeenCalled();
    expect(given.parcelNow()).toMatchObject({
      trackingStatus: 'returned',
      disputedAt: NOW,
      rawStatus: 'Livré au client',
    });
    const asked = { codOrderId: PARCEL.codOrderId, endId: '601', to: 'delivered', actorId: 11 } as const;
    await given.correcting.correct(SCOPE, { ...asked, reason: null, lostAt: null, reverseReturnIds: [] });
    expect(given.parcelNow()).toMatchObject({ trackingStatus: 'delivered', disputedAt: null });
  });

  it('still corrects by itself an end that staff had said first', async () => {
    const given = eventWorld({
      ...overruled,
      ends: [recordedEnd('staff', { id: '601', end: 'returned' })],
      corrected: [],
    });

    expect(await given.service.apply(SCOPE, { ...word, status: 'delivered', rawStatus: 'Livré au client' })).toBe(
      'corrected',
    );
  });
});
