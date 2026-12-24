import { TRACKING_STATUSES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { movesByHand } from '../../domain/hand-moves';

describe('what a member may set by hand', () => {
  it.each([
    ['nothing while the carrier reports the parcel', { manualStatus: false, loginRefused: false }, []],
    [
      'only the end once the carrier refuses the login',
      { manualStatus: false, loginRefused: true },
      ['delivered', 'returned'],
    ],
    ['every stage for a carrier that reports none', { manualStatus: true, loginRefused: false }, TRACKING_STATUSES],
    ['nothing without an account', null, []],
  ])('is %s', (_name, carrier, allowed) => {
    expect(TRACKING_STATUSES.filter((status) => movesByHand(carrier, status))).toEqual(allowed);
  });
});
