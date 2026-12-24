import { CARRIER_ACCOUNT_ERROR_CODES, type CarrierCatalogueView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { availableSystemOf, systemNameOf } from '../../../dashboard/model/catalogue';
import { CarriersApiError, errorMessageIdOf, isForbidden } from '../../../dashboard/model/errors';
import { accountActionsOf } from '../../../dashboard/model/list-view';
import { ratesBodyOf, ratesFormOf } from '../../../dashboard/model/rates-form';

const CATALOGUE: CarrierCatalogueView = {
  families: [
    {
      key: 'f',
      names: { ar: 'ف', en: 'F' },
      systems: [{ key: 'soon', names: { ar: 'قريبا', en: 'Soon' }, status: 'coming_soon' }],
    },
  ],
};

describe('accounts list', () => {
  it('offers each row action only with its permission', () => {
    expect(accountActionsOf(new Set(), {})).toEqual([]);
    expect(accountActionsOf(new Set(['delivery.carriers.edit']), {})).toEqual(['edit', 'rates']);
    expect(accountActionsOf(new Set(['delivery.carriers.delete']), {})).toEqual(['delete']);
  });

  it('offers a price update only for a carrier that gives prices, and only to who may edit', () => {
    // Arrange
    const priced = { priceSync: { syncedAt: null, problem: null, pending: false } };

    // Act and assert
    expect(accountActionsOf(new Set(['delivery.carriers.edit']), priced)).toEqual(['edit', 'rates', 'sync']);
    expect(accountActionsOf(new Set(['delivery.carriers.delete']), priced)).toEqual(['delete']);
  });

  it('words a busy account, a refused permission and anything else', () => {
    const busy = new CarriersApiError(409, CARRIER_ACCOUNT_ERROR_CODES.BUSY);

    expect(errorMessageIdOf(busy)).toBe('carriers.error-busy');
    expect(errorMessageIdOf(new CarriersApiError(403, undefined))).toBe('carriers.error-forbidden');
    expect(errorMessageIdOf(new Error('down'))).toBe('carriers.error-generic');
    expect(isForbidden(new CarriersApiError(403, undefined))).toBe(true);
  });

  it('names a system in the shown language and gives no form to a coming-soon one', () => {
    expect(systemNameOf(CATALOGUE, 'soon', 'ar-DZ')).toBe('قريبا');
    expect(systemNameOf(CATALOGUE, 'gone', 'en')).toBe('gone');
    expect(availableSystemOf(CATALOGUE, 'soon')).toBeNull();
  });
});

describe('refund rates form', () => {
  it('reads an empty amount as the business default', () => {
    expect(ratesBodyOf(ratesFormOf({ home: null, desk: 300 }))).toEqual({ home: null, desk: 300 });
  });

  it('refuses an amount that is not whole', () => {
    expect(ratesBodyOf({ home: '-1', desk: '' })).toBeNull();
  });
});
