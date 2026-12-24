import { TRACKING_STATUSES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { movesByHand, unheardOf } from '../../domain/hand-moves';

const REPORTS = { manualStatus: false, loginRefused: false, accountDeleted: false };
const GONE = new Date('2026-12-24T10:00:00Z');
const END = ['delivered', 'returned'];

describe('what a member may set by hand', () => {
  it.each([
    ['nothing while the carrier reports the parcel', REPORTS, null, [], null],
    ['only the end once the login is refused', { ...REPORTS, loginRefused: true }, null, END, 'login-refused'],
    ['only the end once the account is deleted', { ...REPORTS, accountDeleted: true }, null, END, 'account-deleted'],
    ['only the end once the carrier has it no more', REPORTS, GONE, END, 'parcel-gone'],
    [
      'the deleted account first when the parcel is gone too',
      { ...REPORTS, accountDeleted: true },
      GONE,
      END,
      'account-deleted',
    ],
    [
      'every stage for a carrier that reports none, its account deleted or not',
      { ...REPORTS, manualStatus: true, accountDeleted: true },
      GONE,
      TRACKING_STATUSES,
      null,
    ],
    ['nothing without an account', null, GONE, [], null],
  ])('is %s', (_name, carrier, goneAt, allowed, reason) => {
    expect(TRACKING_STATUSES.filter((status) => movesByHand(carrier, goneAt, status))).toEqual(allowed);
    expect(unheardOf(carrier, goneAt)).toBe(reason);
  });
});
