import { CARRIER_ACCOUNT_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarriersApiError, errorMessageIdOf, errorValuesOf } from '../../../dashboard/model/errors';

describe('what the screen says when something was asked too often', () => {
  it('says to wait and try again', () => {
    expect(errorMessageIdOf(new CarriersApiError(429, undefined))).toBe('carriers.error-too-many');
  });
});

describe('what the screen says when a delivery agent cannot be deleted', () => {
  it('names the parcels nobody answered for', () => {
    const error = new CarriersApiError(409, C.HAS_PARCELS_IN_DOUBT, [], 1);

    expect([errorMessageIdOf(error), errorValuesOf(error)]).toEqual([
      'carriers.error-has-parcels-in-doubt',
      { parcels: 1 },
    ]);
  });

  it('names the parcels still on the road', () => {
    const error = new CarriersApiError(409, C.HAS_PARCELS, [], 2);

    expect([errorMessageIdOf(error), errorValuesOf(error)]).toEqual(['carriers.error-has-parcels', { parcels: 2 }]);
  });
});
