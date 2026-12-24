import { describe, expect, it } from 'vitest';
import {
  COD_ORDER_STATES,
  CUSTOMER_STATUS_GROUPS,
  customerBlockBodySchema,
  customerDetailQuerySchema,
  customerExportQuerySchema,
  customerFilterOf,
  customerListQuerySchema,
  customerNoteBodySchema,
  kpisOf,
  UNSHIPPED_STATES,
  type CustomerCounters,
} from '../../src';

const counters = (overrides: Partial<CustomerCounters> = {}): CustomerCounters => ({
  ordersCount: 0,
  inProgressCount: 0,
  deliveredCount: 0,
  returnedCount: 0,
  canceledCount: 0,
  spent: 0,
  lastReturnedAt: null,
  ...overrides,
});

const filterOf = (query: Record<string, string>) => customerFilterOf(customerListQuerySchema.parse(query));

describe('customer status groups (D4702)', () => {
  it('puts every order state in exactly one group', () => {
    // Arrange
    const grouped = Object.values(CUSTOMER_STATUS_GROUPS).flat();

    // Act
    const sorted = [...grouped].sort();

    // Assert
    expect(sorted).toEqual([...COD_ORDER_STATES].sort());
  });

  it('counts PartiallyDelivered as in progress, not delivered', () => {
    // Assert
    expect(CUSTOMER_STATUS_GROUPS.inProgress).toContain('PartiallyDelivered');
    expect(CUSTOMER_STATUS_GROUPS.delivered).toEqual(['Delivered']);
  });

  it('derives unshipped as the states with a legal move to Cancelled', () => {
    // Assert
    expect([...UNSHIPPED_STATES].sort()).toEqual(['Confirmed', 'Pending', 'Scheduled']);
  });
});

describe('customer views (D4702)', () => {
  it('reads New as exactly one order and Repeat as two or more', () => {
    // Act
    const newView = filterOf({ view: 'new' });
    const repeat = filterOf({ view: 'repeat' });

    // Assert
    expect(newView).toMatchObject({ ordersMin: 1, ordersMax: 1 });
    expect(repeat).toMatchObject({ ordersMin: 2 });
    expect(repeat.ordersMax).toBeUndefined();
  });

  it('reads Returned as at least one returned order and Blocked as banned', () => {
    // Assert
    expect(filterOf({ view: 'returned' })).toMatchObject({ returnsMin: 1 });
    expect(filterOf({ view: 'blocked' })).toMatchObject({ banned: true });
    expect(filterOf({}).banned).toBeUndefined();
  });

  it('tightens a view with the filter bounds the caller adds', () => {
    // Act
    const filter = filterOf({ view: 'repeat', ordersMin: '1', ordersMax: '5' });
    const narrower = filterOf({ view: 'repeat', ordersMin: '4' });

    // Assert
    expect(filter).toMatchObject({ ordersMin: 2, ordersMax: 5 });
    expect(narrower.ordersMin).toBe(4);
  });

  it('keeps the other filters and drops paging and sort', () => {
    // Act
    const filter = filterOf({ wilaya: '16', spentMin: '1000', page: '3', sort: 'spent' });

    // Assert
    expect(filter).toMatchObject({ wilaya: '16', spentMin: 1000 });
    expect(filter).not.toHaveProperty('page');
    expect(filter).not.toHaveProperty('sort');
  });
});

describe('customer list query', () => {
  it('defaults to the All view, last order first, page 1', () => {
    // Act
    const query = customerListQuerySchema.parse({});

    // Assert
    expect(query).toMatchObject({ view: 'all', sort: 'last_order', order: 'desc', page: 1 });
  });

  it('refuses a min above its max, an unknown wilaya and an unknown key', () => {
    // Assert
    expect(customerListQuerySchema.safeParse({ ordersMin: '3', ordersMax: '2' }).success).toBe(false);
    expect(customerListQuerySchema.safeParse({ wilaya: '99' }).success).toBe(false);
    expect(customerListQuerySchema.safeParse({ phone: '0555' }).success).toBe(false);
  });
});

describe('customer query bounds', () => {
  it('refuses a count beyond an int4 column and a page past the deepest offset', () => {
    // Arrange
    const tooBig = String(2_147_483_648);

    // Act
    const counts = ['ordersMin', 'ordersMax', 'returnsMin', 'returnsMax', 'spentMin', 'spentMax'].map(
      (key) => customerListQuerySchema.safeParse({ [key]: tooBig }).success,
    );
    const deepList = customerListQuerySchema.safeParse({ page: '101', limit: '100' }).success;
    const lastList = customerListQuerySchema.safeParse({ page: '100', limit: '100' }).success;
    const deepOrders = customerDetailQuerySchema.safeParse({ ordersPage: '201' }).success;
    const lastOrders = customerDetailQuerySchema.safeParse({ ordersPage: '200' }).success;

    // Assert
    expect(counts).toEqual([false, false, false, false, false, false]);
    expect([deepList, lastList, deepOrders, lastOrders]).toEqual([false, true, false, true]);
    expect(customerExportQuerySchema.safeParse({ spentMax: tooBig }).success).toBe(false);
  });
});

describe('customer export query', () => {
  it('defaults to CSV, takes xlsx, and keeps the format out of the filter', () => {
    // Act
    const plain = customerExportQuerySchema.parse({});
    const excel = customerExportQuerySchema.parse({ format: 'xlsx', view: 'repeat' });

    // Assert
    expect([plain.format, excel.format]).toEqual(['csv', 'xlsx']);
    expect(customerFilterOf(excel)).not.toHaveProperty('format');
    expect(customerExportQuerySchema.safeParse({ format: 'pdf' }).success).toBe(false);
    expect(customerListQuerySchema.safeParse({ format: 'xlsx' }).success).toBe(false);
  });
});

describe('customer KPIs (D4702)', () => {
  it('shows delivered as x of the finished orders with its percent', () => {
    // Act
    const kpis = kpisOf(
      counters({ ordersCount: 6, inProgressCount: 1, deliveredCount: 3, returnedCount: 1, canceledCount: 1 }),
    );

    // Assert
    expect(kpis.orders).toEqual({ count: 6, inProgress: 1 });
    expect(kpis.delivered).toEqual({ count: 3, of: 4, percent: 75 });
  });

  it('gives no percent when nothing is finished yet', () => {
    // Act
    const kpis = kpisOf(counters({ ordersCount: 2, inProgressCount: 1, canceledCount: 1 }));

    // Assert
    expect(kpis.delivered).toEqual({ count: 0, of: 0, percent: null });
  });

  it('carries spent and the last return as they are counted', () => {
    // Act
    const kpis = kpisOf(counters({ returnedCount: 2, spent: 4500, lastReturnedAt: '2026-12-01T10:00:00.000Z' }));

    // Assert
    expect(kpis.spent).toBe(4500);
    expect(kpis.returned).toEqual({ count: 2, lastAt: '2026-12-01T10:00:00.000Z' });
  });
});

describe('customer bodies', () => {
  it('blocks with a spam reason and no cancel unless asked', () => {
    // Assert
    expect(customerBlockBodySchema.parse({ reason: 'fake_orders' })).toEqual({
      reason: 'fake_orders',
      alsoCancelUnshipped: false,
    });
    expect(customerBlockBodySchema.safeParse({ reason: 'spam' }).success).toBe(false);
    const cancel = { reason: 'other', cancelReasonId: '42' };
    expect(customerBlockBodySchema.safeParse(cancel).success).toBe(false);
    expect(customerBlockBodySchema.safeParse({ ...cancel, alsoCancelUnshipped: true }).success).toBe(true);
  });

  it('accepts an empty note to clear it and refuses a control character', () => {
    // Assert
    expect(customerNoteBodySchema.parse({ internalNote: '  ' })).toEqual({ internalNote: '' });
    expect(customerNoteBodySchema.parse({ internalNote: 'line 1\nline 2' }).internalNote).toBe('line 1\nline 2');
    expect(customerNoteBodySchema.safeParse({ internalNote: 'bad\u0007' }).success).toBe(false);
  });
});
