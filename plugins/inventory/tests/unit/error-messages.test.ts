import { INVENTORY_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { detailsOf, messageKeyOf, STATUS_OF_CODE } from '../../api/error-mapping';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';
import { PackNotCountedError, ShipmentOpenError, StockConflictError } from '../../domain/errors';
import { LocationAwaitsAnswerError } from '../../domain/locations/errors';

describe('inventory error messages', () => {
  it('has a status and a text in Arabic and in English for every code', () => {
    const codes = Object.values(INVENTORY_ERROR_CODES);
    const keys = codes.map((code) => messageKeyOf(code).replace('error.', '')).sort();

    expect([...STATUS_OF_CODE.keys()].sort()).toEqual([...codes].sort());
    expect(Object.keys(en.error).sort()).toEqual(keys);
    expect(Object.keys(ar.error).sort()).toEqual(keys);
  });

  it.each([
    { isBeingSent: true, isWaitingItsTurn: false, isInDoubt: false },
    { isBeingSent: false, isWaitingItsTurn: true, isInDoubt: false },
    { isBeingSent: false, isWaitingItsTurn: false, isInDoubt: true },
    { isBeingSent: false, isWaitingItsTurn: false, isInDoubt: false },
  ])(
    'names the order that holds a count up, null when it is hidden (sent: $isBeingSent, waiting: $isWaitingItsTurn, in doubt: $isInDoubt)',
    (state) => {
      const named = detailsOf(new ShipmentOpenError({ orderNumber: '1001', ...state }));
      const hidden = detailsOf(new ShipmentOpenError({ orderNumber: null, ...state }));

      expect([named, hidden]).toEqual([{ orderNumber: '1001' }, { orderNumber: null }]);
    },
  );

  it.each(['1001', null])('names the order a location waits for, null when it is hidden: %s', (orderNumber) => {
    expect(detailsOf(new LocationAwaitsAnswerError(orderNumber))).toEqual({ orderNumber });
  });

  it('names the products of a pack, and adds nothing to any other refusal', () => {
    const products = [{ productId: '4', name: 'Soap' }];

    expect(detailsOf(new PackNotCountedError(products))).toEqual({ products });
    expect(detailsOf(new StockConflictError())).toEqual({});
  });
});
