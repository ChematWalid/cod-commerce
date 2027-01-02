import { formatAmount, type StockEntryView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { STOCK_KEYS } from '../../dashboard/constants';
import {
  correctionWordsOf,
  isCorrectable,
  recordedNowWordsOf,
  typedUnitsOf,
} from '../../dashboard/model/correct-entry-form';

const OPEN_STORE = '3';
const entry = (change: Partial<StockEntryView> = {}): StockEntryView => ({
  ...{ id: '1', recordedAt: '2027-01-02T09:00:00.000Z', storeId: OPEN_STORE, productId: '4', variantId: '5' },
  ...{ packagingId: null, itemName: 'Cap', itemSku: '', kind: 'units', reason: 'received', bucket: 'shelf' },
  ...{ direction: 'in', quantity: 100, note: null, member: null, order: null },
  ...change,
});

describe('the number that really came', () => {
  it.each([
    ['10', 10],
    ['0', 0],
    ['١٠', 10],
    ['1000000', 1_000_000],
  ])('is taken as typed: %s', (text, units) => {
    expect(typedUnitsOf(text, 100)).toEqual({ units });
  });

  it.each(['', '1.5', '-1', 'ten', '1000001'])('is asked again when it is no number of units: "%s"', (text) => {
    expect(typedUnitsOf(text, 100)).toEqual({ errorId: 'inventory.units-came-invalid' });
  });

  it('is refused when it is what stands already, also at 0', () => {
    const same = { errorId: 'inventory.units-came-same' };

    expect([typedUnitsOf('100', 100), typedUnitsOf('0', 0)]).toEqual([same, same]);
  });
});

describe('who may correct an entry', () => {
  const reach = { activeStoreId: OPEN_STORE, held: new Set<string>([STOCK_KEYS.adjust]) };

  it('is a member who may adjust stock, on an entry of the open store that the server lets be corrected', () => {
    expect(isCorrectable(entry({ arrivedUnits: 100 }), reach)).toBe(true);
    expect(isCorrectable(entry({ arrivedUnits: 0 }), reach)).toBe(true);
  });

  it('is nobody else', () => {
    const correctable = entry({ arrivedUnits: 100 });

    expect(isCorrectable(entry(), reach)).toBe(false);
    expect(isCorrectable({ ...correctable, storeId: '8' }, reach)).toBe(false);
    expect(isCorrectable(correctable, { ...reach, activeStoreId: undefined })).toBe(false);
    expect(isCorrectable(correctable, { ...reach, held: new Set([STOCK_KEYS.view, STOCK_KEYS.add]) })).toBe(false);
  });
});

describe('what the history says of a correction', () => {
  it('tells on the correction how many fewer or more came', () => {
    expect(correctionWordsOf(entry({ correctedUnits: -90 }), 'en')).toEqual({
      id: 'inventory.entry-fewer-came',
      values: { count: '90' },
    });
    expect(correctionWordsOf(entry({ correctedUnits: 2 }), 'en')).toEqual({
      id: 'inventory.entry-more-came',
      values: { count: '2' },
    });
  });

  it('tells on the entry what stands now, once that differs', () => {
    const corrected = { id: 'inventory.entry-came', values: { count: '0' } };

    expect(correctionWordsOf(entry({ arrivedUnits: 0 }), 'en')).toEqual(corrected);
    expect(correctionWordsOf(entry({ arrivedUnits: 100 }), 'en')).toBeNull();
    expect(correctionWordsOf(entry(), 'en')).toBeNull();
  });

  it.each(['en', 'ar'])('groups the digits of a large count as the amounts beside it do (%s)', (language) => {
    const words = [
      correctionWordsOf(entry({ correctedUnits: -12_000 }), language),
      correctionWordsOf(entry({ correctedUnits: 12_000 }), language),
      correctionWordsOf(entry({ arrivedUnits: 12_000 }), language),
      recordedNowWordsOf(12_000, language),
    ];

    expect(words.map((said) => said?.values?.['count'])).toEqual(Array(4).fill(formatAmount(12_000, language)));
    expect(formatAmount(12_000, language)).not.toBe('12000');
  });
});
