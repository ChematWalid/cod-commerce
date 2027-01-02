import type { PermissionKey } from '@cod/shared';
import { expect } from 'vitest';
import { seedTracking } from '../isolation/cases/tracking';
import { TRACKING_SWEEP, type TrackingRows, UNKNOWN_TRACKING_ROWS } from '../isolation/tracking-operations';
import { asOwner } from '../isolation/carriers-world';
import { E2E_PORTS } from './support/ports';
import { describeP5Sweep } from './support/p5-sweep-suite';

/** What an assigned-only member holds: every tracking and order key but the two `view-all`. */
const ASSIGNED_GRANTS: readonly PermissionKey[] = [
  'tracking.view',
  'tracking.update',
  'orders.view',
  'orders.dispatch',
  'orders.mark-delivered',
  'orders.print-labels',
  'orders.parcels.mark-lost',
  'orders.parcels.correct-end',
];

const of = (table: string): string => `SELECT * FROM ${table} WHERE "businessId" = ANY($1::bigint[]) ORDER BY 1, 2, 3`;

/** P5.S2's isolation matrix: every tracking route (`tracking-operations.ts`) and table. */
describeP5Sweep<TrackingRows>('P5 isolation: tracked parcels and their history stay inside their business and stores', {
  suite: 'p5-tracking-isolation',
  port: E2E_PORTS.p5TrackingIsolation,
  sweep: TRACKING_SWEEP,
  grants: [...ASSIGNED_GRANTS, 'tracking.view-all', 'orders.view-all'],
  assignedOnlyGrants: ASSIGNED_GRANTS,
  unknownRows: { ...UNKNOWN_TRACKING_ROWS, accountName: 'no such account' } as TrackingRows,
  statements: {
    parcels: of('parcel'),
    actions: of('parcel_action'),
    events: of('parcel_event'),
    keys: of('parcel_event_key'),
    ends: of('parcel_end'),
    corrections: of('parcel_end_correction'),
    labelJobs: of('parcel_label_job'),
    orders: of('cod_order'),
    exports: of('order_export_job'),
  },
  seed: seedTracking,
  ownReads: async ({ http, business, own }) => {
    const page = await asOwner(http, business, 'GET', { path: '/orders/tracking' });
    expect(page['items']).toEqual([expect.objectContaining({ id: own.dispatchedOrderId })]);
    const detail = await asOwner(http, business, 'GET', { path: `/orders/tracking/${own.dispatchedOrderId}` });
    expect(detail['history']).not.toEqual([]);
  },
});
