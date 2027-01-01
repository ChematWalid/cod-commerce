import { describe, expect, it } from 'vitest';
import { deliveryExportRowOf } from '../../domain/delivery-export-row';
import {
  cellsOf,
  exportColumnsOf,
  exportPermissionsOf,
  headerIdsOf,
  orderExportJobRequestSchema,
  tellsPayout,
  templateColumnsOf,
  withoutIdleColumns,
} from '../../domain/order-export';
import { sourceOf } from '../fakes/in-memory-exports';

const NOW = new Date('2026-12-25T10:00:00Z');
const PARCEL = {
  carrierAccountId: '7',
  trackingNumber: 'TRK-1',
  trackingStatus: 'in-transit',
  rawTrackingStatus: 'En route',
  trackingStatusSince: new Date('2026-12-22T09:00:00Z'),
  // 00:30 in Algiers: already the next day there.
  dispatchedAt: new Date('2026-12-20T23:30:00Z'),
  lateSince: new Date('2026-12-25T09:00:00Z'),
};
const cellsFor = (template: 'deliveries' | 'follow-up' | 'cash-reconciliation', parcel: object = PARCEL) =>
  cellsOf(
    deliveryExportRowOf({ ...sourceOf(1), tracking: { ...PARCEL, ...parcel } }, 'Noest', NOW),
    templateColumnsOf(template),
  );

describe('the deliveries export rows', () => {
  it('writes the order columns plus the parcel, dates in the business time zone', () => {
    const cells = cellsFor('deliveries');

    expect(cells).toHaveLength(templateColumnsOf('deliveries').length);
    expect(cells.slice(-6)).toEqual(['Noest', 'TRK-1', 'in-transit', 'En route', '2026-12-21 00:30', '']);
  });

  it('counts the days at the current stage and marks a late parcel, for follow-up', () => {
    expect(cellsFor('follow-up').slice(-5)).toEqual(['Noest', 'TRK-1', 'in-transit', 3, 'yes']);
  });

  it('writes the payment an order awaits, with no buyer in cash reconciliation', () => {
    const delivered = {
      ...{ trackingStatus: 'delivered', deliveredAt: new Date('2026-12-24T12:00:00Z'), lateSince: null },
      payoutState: 'awaiting',
    };

    expect(cellsFor('cash-reconciliation', delivered)).toEqual([
      '#00000001',
      'Noest',
      'TRK-1',
      '2026-12-24 13:00',
      2400,
      2400,
      400,
      'awaiting',
    ]);
    expect(templateColumnsOf('cash-reconciliation')).not.toContain('customerName');
  });

  it.each(['delivered', 'returned', 'lost'])('counts no days at a stage once the parcel is %s', (trackingStatus) => {
    expect(cellsFor('follow-up', { trackingStatus })).toContain('');
    expect(cellsFor('follow-up', { trackingStatus })).not.toContain(3);
  });

  it('leaves the payment empty for an order that awaits none', () => {
    expect(cellsFor('cash-reconciliation', { trackingStatus: 'delivered', payoutState: null }).at(-1)).toBe('');
  });

  it.each(['paid', 'withdrawn'])('says that the payment of an order was %s', (payoutState) => {
    expect(cellsFor('cash-reconciliation', { trackingStatus: 'delivered', payoutState }).at(-1)).toBe(payoutState);
  });

  it('shows the cash of a returned order whose buyer paid the delivery, and that it awaits its payout', () => {
    const tracking = { ...PARCEL, trackingStatus: 'returned', payoutState: 'awaiting' as const };
    const returned = { ...sourceOf(1), collect: 500, tracking };

    expect(deliveryExportRowOf(returned, 'Noest', NOW)).toMatchObject({ collect: 500, payoutState: 'awaiting' });
  });

  it('reconciles an exchange by what its courier collected', () => {
    const columns = templateColumnsOf('cash-reconciliation');
    const exchange = { ...sourceOf(1), collect: 900, tracking: { ...PARCEL, trackingStatus: 'delivered' } };

    const { header, rows } = withoutIdleColumns(columns, {
      header: headerIdsOf(columns),
      rows: [cellsOf(deliveryExportRowOf(exchange, 'Noest', NOW), columns)],
    });

    expect(rows[0]?.[header.indexOf('order-ops.export.collect')]).toBe(900);
  });

  it('leaves out the payout, and nothing else, for who may not see it', () => {
    const all = templateColumnsOf('cash-reconciliation');

    expect(exportColumnsOf('cash-reconciliation', true)).toEqual(all);
    expect(exportColumnsOf('cash-reconciliation', false)).toEqual(all.filter((key) => key !== 'payoutState'));
  });

  it('tells the payout by its column or by the filter that found its orders', () => {
    const columns = exportColumnsOf('cash-reconciliation', false);

    expect(tellsPayout({ columns })).toBe(false);
    expect(tellsPayout({ columns, tracking: {} })).toBe(false);
    expect(tellsPayout({ columns, tracking: { payout: 'paid' } })).toBe(true);
    expect(tellsPayout({ columns: templateColumnsOf('cash-reconciliation') })).toBe(true);
  });

  it('reads a job stored without its columns as one with every column of its template', () => {
    const stored = { template: 'cash-reconciliation', query: {}, header: [], script: 'fr' };

    expect(orderExportJobRequestSchema.parse(stored).columns).toEqual(templateColumnsOf('cash-reconciliation'));
  });

  it('asks for the stock warnings to export the orders that are short on stock', () => {
    expect(exportPermissionsOf({ template: 'everything', query: { stock: 'short' } })).toContain(
      'orders.stock-warnings.view',
    );
  });

  it('asks for every parcel of the store on top of every order of it', () => {
    expect(exportPermissionsOf({ template: 'everything', query: {} })).toEqual(['orders.view', 'orders.view-all']);
    expect(exportPermissionsOf({ template: 'follow-up', query: {} })).toContain('tracking.view-all');
    expect(headerIdsOf(templateColumnsOf('follow-up'))).not.toContain('carrier');
  });
});
