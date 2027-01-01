import { describe, expect, it } from 'vitest';
import {
  INT_COLUMN_MAX,
  ORDER_BULK_MAX,
  ORDER_COUNT_CAP,
  ORDER_LIST_DATE_PRESETS,
  ORDER_LIST_PAGE_MAX,
  ORDER_LIST_PAGE_SIZE,
  ORDER_LIST_TABS,
  orderListQuerySchema,
} from '../../src/index';

const parse = (input: unknown) => orderListQuerySchema.safeParse(input);
const statesOf = (id: string) => ORDER_LIST_TABS.find((tab) => tab.id === id)?.states;

describe('order list data (D4213)', () => {
  it('maps each tab to the states it lists, All to none', () => {
    expect(ORDER_LIST_TABS.map((tab) => tab.id)).toEqual(['all', 'to-confirm', 'callbacks', 'ready']);
    expect(statesOf('to-confirm')).toEqual(['Pending']);
    expect(statesOf('callbacks')).toEqual(['Scheduled']);
    expect(statesOf('ready')).toEqual(['Confirmed']);
    expect(statesOf('all')).toBeNull();
  });

  it('holds presets as hours and the page and count bounds as data', () => {
    expect(ORDER_LIST_DATE_PRESETS).toEqual({ '24h': 24, '7d': 168, '30d': 720, '90d': 2160, '1y': 8760 });
    expect(ORDER_LIST_PAGE_SIZE).toBe(20);
    expect(ORDER_LIST_PAGE_MAX).toBe(100);
    expect(ORDER_COUNT_CAP).toBe(1000);
    expect(ORDER_BULK_MAX).toBe(100);
  });
});

describe('orderListQuerySchema (D4214)', () => {
  it('reads URL text: comma lists, numbers and booleans as strings', () => {
    const result = parse({
      tab: 'ready',
      q: ' 0555 ',
      storeIds: '1234567890123,1234567890124',
      statuses: 'pending,canceled',
      wilayaCodes: '16,31',
      hasDiscount: 'true',
      itemCountMin: '2',
      promoCode: ' sale10 ',
      limit: '50',
    });

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      tab: 'ready',
      q: '0555',
      storeIds: ['1234567890123', '1234567890124'],
      statuses: ['pending', 'canceled'],
      wilayaCodes: ['16', '31'],
      hasDiscount: true,
      itemCountMin: 2,
      promoCode: 'SALE10',
      limit: 50,
    });
  });

  it('reads an API body the same way', () => {
    const result = parse({ storeIds: ['1234567890123'], statuses: ['pending'], hasDiscount: false, assignee: 'me' });

    expect(result.data).toMatchObject({
      storeIds: ['1234567890123'],
      statuses: ['pending'],
      hasDiscount: false,
      assignee: 'me',
    });
  });

  it('takes short as the only stock filter', () => {
    expect(parse({ stock: 'short' }).data).toEqual({ stock: 'short' });
    expect(parse({ stock: 'enough' }).success).toBe(false);
    expect(parse({ parcel: 'in-doubt' }).data).toEqual({ parcel: 'in-doubt' });
    expect(parse({ parcel: 'known' }).success).toBe(false);
  });

  it('drops unknown keys', () => {
    expect(parse({ tab: 'all', evil: 'x' }).data).not.toHaveProperty('evil');
  });

  it('takes an assignee as me, none or an id', () => {
    expect(parse({ assignee: 'none' }).success).toBe(true);
    expect(parse({ assignee: '1234567890123' }).success).toBe(true);
    expect(parse({ assignee: 'someone' }).success).toBe(false);
  });

  it('refuses abandoned and database-spelled statuses', () => {
    expect(parse({ statuses: ['abandoned'] }).success).toBe(false);
    expect(parse({ excludedStatuses: ['Pending'] }).success).toBe(false);
    expect(parse({ excludedStatuses: ['canceled'] }).success).toBe(true);
  });

  it('refuses after and before together', () => {
    expect(parse({ after: 'a', before: 'b' }).success).toBe(false);
    expect(parse({ after: 'a' }).success).toBe(true);
  });

  it('bounds the limit, the item count and the date range', () => {
    expect(parse({ limit: 0 }).success).toBe(false);
    expect(parse({ limit: ORDER_LIST_PAGE_MAX + 1 }).success).toBe(false);
    expect(parse({ itemCountMin: 0 }).success).toBe(false);
    expect(parse({ from: '2026-01-01T00:00:00Z', to: '2027-01-03T00:00:00Z' }).success).toBe(false);
    expect(parse({ from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' }).success).toBe(true);
    expect(parse({ from: '2026-02-01T00:00:00Z', to: '2026-01-01T00:00:00Z' }).success).toBe(false);
  });

  it('takes a preset or a range, not both', () => {
    expect(parse({ datePreset: '7d' }).success).toBe(true);
    expect(parse({ datePreset: '2d' }).success).toBe(false);
    expect(parse({ datePreset: '7d', from: '2026-01-01T00:00:00Z' }).success).toBe(false);
  });

  it('refuses a min item count above the max', () => {
    expect(parse({ itemCountMin: 5, itemCountMax: 2 }).success).toBe(false);
  });

  it('bounds product, variant and item count to the integer columns they compare with', () => {
    expect(parse({ productId: String(INT_COLUMN_MAX), variantId: '7', itemCountMax: INT_COLUMN_MAX }).success).toBe(
      true,
    );
    for (const bad of [
      { productId: String(INT_COLUMN_MAX + 1) },
      { variantId: '3000000000' },
      { itemCountMin: INT_COLUMN_MAX + 1 },
      { itemCountMax: INT_COLUMN_MAX + 1 },
    ]) {
      expect(parse(bad).success).toBe(false);
    }
  });

  it('takes up to one page of order ids, as a comma list or an array', () => {
    const page = Array.from({ length: ORDER_LIST_PAGE_MAX }, (_, index) => String(index + 1));

    expect(parse({ ids: '11,12' }).data?.ids).toEqual(['11', '12']);
    expect(parse({ ids: page }).success).toBe(true);
    expect(parse({ ids: [...page, '101'] }).success).toBe(false);
  });
});
