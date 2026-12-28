import { CORRECTED_PARCEL_ENDS, PARCEL_ENDS, TRACKING_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { AskedCorrection } from '../../domain/end-correction';
import { ReturnsContradictedError } from '../../domain/errors';
import type { ParcelEventInput } from '../../domain/ports/apply-parcel-event.port';
import {
  DISPATCHED_AT,
  eventWorld as world,
  expectNothingWritten as writtenBy,
  heardRow,
  type Known,
  NOW,
  PARCEL,
  recordedEnd,
  SCOPE,
} from '../fixtures/event-world';

const ENDED_AT = new Date('2026-12-28T09:00:00Z');
const OUT_AT = new Date('2026-12-28T07:00:00Z');
const DAY_25 = new Date('2026-12-25T22:30:00Z');
const LOST_AT = new Date('2026-12-28T08:00:00Z');
const asked = (change: Partial<AskedCorrection> = {}): AskedCorrection => ({
  codOrderId: PARCEL.codOrderId,
  endId: '600',
  to: 'on_the_way',
  reason: null,
  lostAt: null,
  reverseReturnIds: [],
  actorId: 11,
  ...change,
});
const ended = (known: Known = {}): Known => ({
  ends: [recordedEnd('staff', { stageBefore: 'out-for-delivery' })],
  history: [
    heardRow({ status: 'in-transit' }),
    heardRow({ status: 'out-for-delivery', occurredAt: OUT_AT }),
    heardRow({ status: 'delivered', source: 'staff', occurredAt: ENDED_AT }),
  ],
  ...known,
  parcel: { trackingStatus: 'delivered', lastEventAt: ENDED_AT, disputedAt: null, ...known.parcel },
});
const byCarrier = (known: Known = {}): Known => ended({ ends: [recordedEnd('carrier')], ...known });

describe('correcting how a parcel ended', () => {
  it.each(
    PARCEL_ENDS.flatMap((from) => CORRECTED_PARCEL_ENDS.filter((to) => to !== from).map((to) => [from, to] as const)),
  )('from %s to %s leaves it as if it had only ever ended the second way', async (from, to) => {
    const end = recordedEnd('staff', { end: from, stageBefore: 'out-for-delivery' });
    const { correcting, wrote, parcelNow, locks } = world(ended({ ends: [end], parcel: { trackingStatus: from } }));
    const isLost = to === 'lost';
    const reason = isLost ? 'Stolen' : null;

    await correcting.correct(SCOPE, asked({ to: to, reason, lostAt: isLost ? LOST_AT : null }));

    expect(locks).toEqual(['order', 'parcel']);
    expect(wrote.correct).toHaveBeenCalledExactlyOnceWith(SCOPE, {
      ...{ endId: '600', parcelId: PARCEL.id, storeId: PARCEL.storeId, to },
      ...{ source: 'staff', actorId: 11, note: reason, correctedAt: NOW },
    });
    expect(wrote.takeBackEnd).toHaveBeenCalledOnce();
    expect(wrote.reopen).toHaveBeenCalledExactlyOnceWith(SCOPE, expect.anything(), { source: 'staff', actorId: 11 });
    expect(wrote.endCorrected.mock.calls[0]?.[1]).toEqual({
      ...{ endId: '600', parcelId: PARCEL.id, orderId: PARCEL.orderId, codOrderId: PARCEL.codOrderId },
      ...{ storeId: PARCEL.storeId, carrierAccountId: PARCEL.carrierAccountId, from, to, source: 'staff' },
      ...{ endedAt: ENDED_AT.toISOString(), recordedAt: NOW.toISOString() },
    });
    if (to === 'on_the_way') {
      expect(wrote.record).not.toHaveBeenCalled();
      expect(parcelNow()).toMatchObject({ trackingStatus: 'out-for-delivery', lastEventAt: OUT_AT });
    } else {
      expect(wrote.record).toHaveBeenCalledExactlyOnceWith(
        SCOPE,
        expect.objectContaining({
          end: to,
          endedAt: isLost ? LOST_AT : NOW,
          reason,
          stageBefore: 'out-for-delivery',
        }),
      );
      expect(wrote.finish).toHaveBeenCalledExactlyOnceWith(SCOPE, expect.anything(), to, {
        source: 'staff',
        actorId: 11,
      });
      expect(wrote.statusChanged.mock.calls[0]?.[1]).toMatchObject({ from: 'out-for-delivery', to, endId: '701' });
    }
    expect(wrote.settle).toHaveBeenCalledExactlyOnceWith(SCOPE, {
      ...{ codOrderId: PARCEL.codOrderId, storeId: PARCEL.storeId, to, endId: '600' },
      ...{ reverseReturnIds: [], staff: { actorId: 11 } },
    });
    expect(wrote.corrected).toHaveBeenCalledOnce();
  });

  it('puts the order back at the stage before, since when it was there, its warning gone and its carrier asked at once', async () => {
    const { correcting, wrote, parcelNow } = world(ended({ parcel: { disputedAt: NOW, checksStoppedAt: NOW } }));

    await correcting.correct(SCOPE, asked());

    expect(wrote.takeBackEnd.mock.calls[0]?.[2]).toEqual({
      trackingStatus: 'out-for-delivery',
      trackingStatusSince: OUT_AT,
    });
    expect(parcelNow()).toMatchObject({ disputedAt: null, checksStoppedAt: null, nextCheckAt: null });
  });

  it('counts a parcel that ended straight after its dispatch as at the desk since then', async () => {
    const { correcting, wrote } = world(
      ended({ ends: [recordedEnd('staff', { stageBefore: 'to-desk' })], history: [] }),
    );

    await correcting.correct(SCOPE, asked());

    expect(wrote.takeBackEnd.mock.calls[0]?.[2]).toEqual({
      trackingStatus: 'to-desk',
      trackingStatusSince: DISPATCHED_AT,
    });
  });

  it.each<[string, Known]>([
    ['the carrier contradicts it', { parcel: { disputedAt: NOW } }],
    ['staff said it', { ends: [recordedEnd('staff')] }],
  ])('needs no reason once %s', async (_case, known) => {
    const { correcting, wrote } = world(byCarrier(known));

    await correcting.correct(SCOPE, asked());

    expect(wrote.correct).toHaveBeenCalledOnce();
  });

  it.each<[string, Known]>([
    ['its account was deleted', { carrier: { accountDeleted: true } }],
    ['its login is refused', { carrier: { loginRefused: true } }],
    ['the carrier has no such parcel', { parcel: { carrierDeletedAt: NOW } }],
    [
      'the carrier has been silent for as long as the business waits',
      { silenceDays: 3, parcel: { lastReportedAt: DAY_25 } },
    ],
  ])("takes a carrier's end with a reason, and only then, once %s", async (_case, known) => {
    const without = world(byCarrier(known));
    const given = world(byCarrier(known));

    await expect(without.correcting.correct(SCOPE, asked())).rejects.toMatchObject({
      code: C.CORRECTION_REASON_REQUIRED,
    });
    await given.correcting.correct(SCOPE, asked({ reason: 'The buyer never got it' }));

    expect(writtenBy(without)).toEqual([]);
    expect(given.wrote.correct.mock.calls[0]?.[1]).toMatchObject({ note: 'The buyer never got it', actorId: 11 });
  });

  it.each<[string, Known, Partial<AskedCorrection>, string]>([
    ["the carrier's own end, though a reason is given", byCarrier(), { reason: 'I say so' }, C.END_IS_THE_CARRIERS],
    [
      'one whose carrier spoke a day too late for that, by the calendar of the business',
      byCarrier({ silenceDays: 3, parcel: { lastReportedAt: new Date('2026-12-25T23:30:00Z') } }),
      { reason: 'I say so' },
      C.END_IS_THE_CARRIERS,
    ],
    [
      'one we only stopped asking about',
      byCarrier({ parcel: { checksStoppedAt: NOW } }),
      { reason: 'I say so' },
      C.END_IS_THE_CARRIERS,
    ],
    ['another end than the one the member saw', ended(), { endId: '599' }, C.END_CHANGED],
    ['the end it has already', ended(), { to: 'delivered' }, C.END_CHANGED],
    ['a parcel that has not ended', ended({ parcel: { trackingStatus: 'in-transit' } }), {}, C.END_CHANGED],
    ['one that was taken back', ended({ parcel: { state: 'undispatched' } }), {}, C.END_CHANGED],
    [
      'a loss before its dispatch',
      ended(),
      { to: 'lost', reason: 'Stolen', lostAt: new Date('2026-12-26T10:00:00Z') },
      C.LOST_DATE_INVALID,
    ],
  ])('refuses %s, and writes nothing', async (_case, known, change, code) => {
    const given = world(known);

    await expect(given.correcting.correct(SCOPE, asked(change))).rejects.toMatchObject({ code });

    expect(writtenBy(given)).toEqual([]);
  });

  it('names the processed returns it contradicts, and goes on only when the member named exactly those', async () => {
    const contradicted = [{ id: '1', kind: 'undelivered', restock: 3, damaged: 1, missing: 0 }] as const;
    const kaftan = { name: 'Kaftan', bucket: 'shelf' } as const;
    const countedSince = [
      { ...kaftan, returnId: '1' },
      { ...kaftan, returnId: '2' },
    ];
    const given = world(ended({ contradicted, countedSince }));

    for (const reverseReturnIds of [[], ['2'], ['1', '2']]) {
      const refused: unknown = await given.correcting
        .correct(SCOPE, asked({ reverseReturnIds }))
        .catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(ReturnsContradictedError);
      expect(refused).toMatchObject({ returns: [{ ...contradicted[0], countedSince: [kaftan] }] });
    }
    expect(writtenBy(given)).toEqual([]);
    await given.correcting.correct(SCOPE, asked({ reverseReturnIds: ['1'] }));

    expect(given.wrote.settle.mock.calls[0]?.[1]).toMatchObject({ reverseReturnIds: ['1'] });
  });
});

describe('after a correction', () => {
  const SAID_AT = new Date('2026-12-28T11:00:00Z');
  const word: ParcelEventInput = {
    ...{ parcelId: PARCEL.id, occurredAt: SAID_AT, eventKey: 'k', source: 'carrier' },
    ...{ status: 'delivered', rawStatus: 'Livré' },
  };
  const corrected: Known = {
    ends: [recordedEnd('carrier')],
    corrected: ['600'],
    parcel: { rawStatus: 'Livré' },
  };

  it.each([
    ['as what it is now', { isCurrent: true }, 'Livré'],
    ['dated no later than the end that was wrong', { occurredAt: ENDED_AT }, 'Livré'],
    ['late, dated before that end, once another word replaced it', { occurredAt: OUT_AT }, 'En transit'],
  ] as const)('the word of the wrong end, said %s, changes nothing', async (_case, said, rawStatus) => {
    const given = world({ ...corrected, parcel: { rawStatus } });

    expect(await given.service.apply(SCOPE, { ...word, ...said })).toBe('unchanged');

    expect(writtenBy(given)).toEqual([]);
  });

  it.each([
    ['another word', { isCurrent: true, status: 'returned', rawStatus: 'Retourné' }],
    ['the same word for something that happened since', {}],
  ] as const)('%s ends it again', async (_case, said) => {
    const { service, wrote } = world(corrected);

    expect(await service.apply(SCOPE, { ...word, ...said })).toBe('applied');

    expect(wrote.record).toHaveBeenCalledOnce();
  });

  it('the word of the wrong end counts again once the carrier said another between', async () => {
    const { service } = world({ ...corrected, parcel: { rawStatus: 'En route' } });

    expect(await service.apply(SCOPE, { ...word, isCurrent: true })).toBe('applied');
  });

  const byHand = { ...word, source: 'staff', rawStatus: null, actorId: 11 } satisfies ParcelEventInput;
  const reopened = async (heard: Partial<ParcelEventInput> | null) => {
    const given = world(byCarrier({ parcel: { rawStatus: 'Livré', disputedAt: NOW } }));
    await given.correcting.correct(SCOPE, asked());
    if (heard !== null) await given.service.apply(SCOPE, { ...word, ...heard });
    return given.service.apply(SCOPE, byHand);
  };

  it.each<[string, Partial<ParcelEventInput> | null]>([
    ['nothing more was heard', null],
    ['the carrier repeats the word of the wrong end', { isCurrent: true }],
    ['the carrier says a word that is no stage', { status: null, rawStatus: 'Colis en litige' }],
  ])("a member may end the parcel whose carrier's end they took back while %s", async (_case, heard) => {
    expect(await reopened(heard)).toBe('applied');
  });

  it.each<[string, Partial<ParcelEventInput>]>([
    ['another stage', { status: 'returning', rawStatus: 'Retour vers agence' }],
    ['the stage it is at', { status: 'in-transit', rawStatus: 'En transit' }],
  ])('a member may not end it by hand once its carrier tells %s', async (_case, heard) => {
    expect(await reopened(heard)).toBe('not-manual');
  });

  it("gives nobody the carrier's word after an end staff had said", async () => {
    const { correcting, service } = world(ended());
    await correcting.correct(SCOPE, asked());

    expect(await service.apply(SCOPE, byHand)).toBe('not-manual');
  });
});
