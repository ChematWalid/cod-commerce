import { CARRIER_TRACKING_STATUSES, TRACKING_STATUSES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { movesByHand, unheardOf } from '../../domain/hand-moves';

const REPORTS = { manualStatus: false, loginRefused: false, accountDeleted: false };
const GONE = new Date('2026-12-24T10:00:00Z');
const END = ['delivered', 'returned'];

describe('what a member may set by hand', () => {
  it.each([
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
  ])('is $is', ({ carrier, goneAt, allowed, reason }) => {
    expect(TRACKING_STATUSES.filter((status) => movesByHand(carrier, goneAt, status))).toEqual(allowed);
    expect(unheardOf(carrier, goneAt)).toBe(reason);
  });
});
