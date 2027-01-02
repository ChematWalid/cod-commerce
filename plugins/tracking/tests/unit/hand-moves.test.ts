import { CARRIER_TRACKING_STATUSES, TRACKING_STATUSES, type TrackingStatus, type UnheardReason } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type HandMoves, movesByHand, unheardOf } from '../../domain/hand-moves';
import { REPORTING as REPORTS } from '../fixtures/event-world';

const PARTLY = { ...REPORTS, readsAsPartlyAccepted: (word: string) => word === 'Partiel' };
const GONE = new Date('2026-12-24T10:00:00Z');
const END: readonly TrackingStatus[] = ['delivered', 'returned'];

interface Case {
  readonly is: string;
  readonly carrier: HandMoves | null;
  readonly goneAt: Date | null;
  readonly rawStatus?: string;
  readonly allowed: readonly TrackingStatus[];
  readonly reason: UnheardReason | null;
}

describe('what a member may set by hand', () => {
  it.each<Case>([
    { is: 'nothing while the carrier reports the parcel', carrier: REPORTS, goneAt: null, allowed: [], reason: null },
    {
      is: 'only the end once the login is refused',
      carrier: { ...REPORTS, loginRefused: true },
      goneAt: null,
      allowed: END,
      reason: 'login-refused',
    },
    {
      is: 'only the end once the account is deleted',
      carrier: { ...REPORTS, accountDeleted: true },
      goneAt: null,
      allowed: END,
      reason: 'account-deleted',
    },
    {
      is: 'only the end once the carrier has it no more',
      carrier: REPORTS,
      goneAt: GONE,
      allowed: END,
      reason: 'parcel-gone',
    },
    {
      is: 'only the end once the carrier answered nothing for as long as the business allows',
      carrier: { ...REPORTS, silentDays: 15 },
      goneAt: null,
      allowed: END,
      reason: 'carrier-silent',
    },
    {
      is: 'told by the deleted account first when the parcel is gone too',
      carrier: { ...REPORTS, accountDeleted: true },
      goneAt: GONE,
      allowed: END,
      reason: 'account-deleted',
    },
    {
      is: 'every stage but lost for a carrier that reports none, its account deleted or not',
      carrier: { ...REPORTS, manualStatus: true, accountDeleted: true },
      goneAt: GONE,
      allowed: CARRIER_TRACKING_STATUSES,
      reason: null,
    },
    { is: 'nothing without an account', carrier: null, goneAt: GONE, allowed: [], reason: null },
    {
      is: 'only delivered while the carrier says the buyer kept part of it',
      ...{ carrier: PARTLY, goneAt: null, rawStatus: 'Partiel' },
      ...{ allowed: ['delivered'], reason: null },
    },
    {
      is: 'nothing once that carrier says another word',
      ...{ carrier: PARTLY, goneAt: null, rawStatus: 'En livraison' },
      ...{ allowed: [], reason: null },
    },
    {
      is: 'nothing when another carrier says the same word',
      ...{ carrier: REPORTS, goneAt: null, rawStatus: 'Partiel' },
      ...{ allowed: [], reason: null },
    },
  ])('is $is', ({ carrier, goneAt, rawStatus = null, allowed, reason }) => {
    const parcel = { carrierDeletedAt: goneAt, rawStatus };

    expect(TRACKING_STATUSES.filter((status) => movesByHand(carrier, parcel, status))).toEqual(allowed);
    expect(unheardOf(carrier, goneAt)).toBe(reason);
  });
});
