import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_ACTIONS,
  DURABLE_JOB_KINDS,
  IMPORTS_EXPORTS_JOB_KINDS,
  ORDER_EXPORT_COLUMNS,
  ORDER_EXPORT_DOWNLOAD_TTL_SECONDS,
  ORDER_EXPORT_MAX_ROWS,
  ORDER_EXPORT_SYNC_MAX_ROWS,
  ORDER_EXPORT_TEMPLATES,
  orderExportBodySchema,
} from '../../src/index';

const columnsOf = (id: string): readonly string[] =>
  ORDER_EXPORT_TEMPLATES.find((template) => template.id === id)?.columns ?? [];

describe('order export templates', () => {
  it('offers everything, a delivery sheet and an accounting sheet', () => {
    expect(ORDER_EXPORT_TEMPLATES.map((template) => template.id)).toEqual([
      'everything',
      'delivery-sheet',
      'accounting',
    ]);
  });

  it('only names columns that exist, each with a header id', () => {
    const keys = ORDER_EXPORT_COLUMNS.map((column) => column.key);

    for (const template of ORDER_EXPORT_TEMPLATES) {
      for (const column of template.columns) expect(keys).toContain(column);
    }
    for (const column of ORDER_EXPORT_COLUMNS) expect(column.headerId).toMatch(/^order-ops\.export\./);
  });

  it('puts the delivery facts, the national phone and the COD total on the delivery sheet', () => {
    const sheet = columnsOf('delivery-sheet');

    for (const key of [
      'orderNumber',
      'customerName',
      'phoneNational',
      'wilaya',
      'commune',
      'address',
      'deliveryType',
      'total',
    ]) {
      expect(sheet).toContain(key);
    }
  });

  it('has no duplicate column in a template', () => {
    for (const template of ORDER_EXPORT_TEMPLATES) {
      expect(new Set(template.columns).size).toBe(template.columns.length);
    }
  });

  it('keeps buyer name, phone and address off the accounting sheet', () => {
    const sheet = columnsOf('accounting');

    for (const key of ['customerName', 'phoneNational', 'address']) expect(sheet).not.toContain(key);
  });
});

describe('order export body', () => {
  const body = { storeId: '11', scope: 'all', template: 'delivery-sheet', format: 'csv' };

  it('takes a store, a scope, a template, a format and the list query', () => {
    const parsed = orderExportBodySchema.parse({ ...body, query: { tab: 'ready', limit: '20' } });

    expect(parsed.query).toEqual({ tab: 'ready', limit: 20 });
  });

  it('takes this page as the ids it shows, and refuses a page export naming none', () => {
    const page = { ...body, scope: 'page' };

    expect(orderExportBodySchema.safeParse({ ...page, query: { ids: ['21', '22'] } }).success).toBe(true);
    expect(orderExportBodySchema.safeParse({ ...page, query: { tab: 'ready' } }).success).toBe(false);
    expect(orderExportBodySchema.safeParse(page).success).toBe(false);
  });

  it('refuses an unknown template, format or scope, and a numeric store id', () => {
    for (const bad of [{ template: 'x' }, { format: 'pdf' }, { scope: 'ids' }, { storeId: 11 }]) {
      expect(orderExportBodySchema.safeParse({ ...body, ...bad }).success).toBe(false);
    }
  });
});

describe('order export limits and kinds', () => {
  it('has the sync, hard and link bounds as data', () => {
    expect(ORDER_EXPORT_SYNC_MAX_ROWS).toBe(500);
    expect(ORDER_EXPORT_MAX_ROWS).toBe(20_000);
    expect(ORDER_EXPORT_DOWNLOAD_TTL_SECONDS).toBe(3600);
  });

  it('names the queue kind, the durable id kind and the activity code', () => {
    expect(IMPORTS_EXPORTS_JOB_KINDS.orderExport).toBe('order-export');
    expect(DURABLE_JOB_KINDS.orderExport).toBe('oex');
    expect(ACTIVITY_ACTIONS.ORDER_EXPORTED).toBe('orders.order.exported');
  });
});
