import { describe, expect, it } from 'vitest';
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

  it('can be taken off a saved link that was refused', () => {
    expect(offersPayoutFilter(undefined, { payout: 'paid' })).toBe(true);
  });
});
