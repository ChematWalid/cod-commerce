import { describe, expect, it } from 'vitest';
import { CustomersApiError, errorMessageIdOf } from '../../dashboard/model/errors';
import {
  activeFilterCount,
  ANY,
  filterParamsOf,
  INITIAL_LIST_STATE,
  listParamsOf,
} from '../../dashboard/model/list-state';
import { telUrlOf, whatsappUrlOf } from '../../dashboard/model/view';

describe('customers list state', () => {
  it('sends only the filters that are on, the tab and the sort', () => {
    // Arrange
    const state = { ...INITIAL_LIST_STATE, view: 'repeat' as const, wilaya: '16', spentMin: '5000', search: '  sara ' };

    // Act
    const params = filterParamsOf(state);

    // Assert
    expect(params).toMatchObject({
      view: 'repeat',
      wilaya: '16',
      spentMin: '5000',
      search: 'sara',
      sort: 'last_order',
    });
    expect(params['storeId']).toBeUndefined();
    expect(params['ordersMin']).toBeUndefined();
  });

  it('drops a number that is not a whole number and turns a day into the start and end of that day', () => {
    // Arrange
    const state = { ...INITIAL_LIST_STATE, ordersMin: 'abc', lastOrderFrom: '2026-12-01', lastOrderTo: '2026-12-02' };

    // Act
    const params = filterParamsOf(state);

    // Assert
    expect(params['ordersMin']).toBeUndefined();
    expect(params['lastOrderFrom']).toBe('2026-12-01T00:00:00.000Z');
    expect(params['lastOrderTo']).toBe('2026-12-02T23:59:59.999Z');
  });

  it('adds the page to the list query only', () => {
    // Arrange / Act
    const list = listParamsOf({ ...INITIAL_LIST_STATE, page: 3 });

    // Assert
    expect(list['page']).toBe('3');
    expect(filterParamsOf(INITIAL_LIST_STATE)['page']).toBeUndefined();
  });

  it('counts the filters on, not the tab or the sort', () => {
    // Arrange
    const state = {
      ...INITIAL_LIST_STATE,
      view: 'blocked' as const,
      sort: 'spent' as const,
      status: 'returned',
      storeId: ANY,
    };

    // Act / Assert
    expect(activeFilterCount(state)).toBe(1);
  });
});

describe('customers dashboard view helpers', () => {
  it('reads a refusal by its code and falls back by status', () => {
    // Arrange / Act / Assert
    expect(errorMessageIdOf(new CustomersApiError(403, 'customers.phone-search-forbidden'))).toBe(
      'customers.error-phone-search',
    );
    expect(errorMessageIdOf(new CustomersApiError(403, undefined))).toBe('customers.error-forbidden');
    expect(errorMessageIdOf(new Error('x'))).toBe('customers.error-generic');
  });

  it('builds the WhatsApp link from digits and the call link from the number', () => {
    // Arrange / Act / Assert
    expect(whatsappUrlOf('+213555123411')).toBe('https://wa.me/213555123411');
    expect(telUrlOf('+213555123411')).toBe('tel:+213555123411');
  });
});
