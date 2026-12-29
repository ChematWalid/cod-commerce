import { describe, expect, it } from 'vitest';
import { errorMessageIdOf, TrackingApiError } from '../../dashboard/model/errors';
import { offersPayoutFilter, payoutLabelIdOf } from '../../dashboard/model/payout';

describe('the payout on the tracking page', () => {
  it('has no badge when the answer leaves it out, nor while no payout is due', () => {
    expect(payoutLabelIdOf({})).toBeNull();
    expect(payoutLabelIdOf({ payoutState: null })).toBeNull();
  });

  it.each(['awaiting', 'paid', 'withdrawn'] as const)('has the badge of a payout that is %s', (payoutState) => {
    expect(payoutLabelIdOf({ payoutState })).toBe(`tracking.payout-${payoutState}`);
  });

  it('is offered as a filter only to who may see it', () => {
    expect(offersPayoutFilter({ showsPayout: true }, {})).toBe(true);
    expect(offersPayoutFilter({ showsPayout: false }, {})).toBe(false);
    expect(offersPayoutFilter(undefined, {})).toBe(false);
  });

  it('says no permission when its filter is refused', () => {
    expect(errorMessageIdOf(new TrackingApiError(403, undefined))).toBe('tracking.error-forbidden');
  });

  it('can be taken off a saved link that was refused', () => {
    expect(offersPayoutFilter(undefined, { payout: 'paid' })).toBe(true);
  });
});
