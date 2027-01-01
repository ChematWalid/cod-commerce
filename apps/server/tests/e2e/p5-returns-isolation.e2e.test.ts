import type { PermissionKey } from '@cod/shared';
import { expect } from 'vitest';
import { seedReturns } from '../isolation/cases/returns';
import { asOwner } from '../isolation/carriers-world';
import { RETURNS_SWEEP, type ReturnsRows, UNKNOWN_RETURNS_ROWS } from '../isolation/returns-operations';
import { E2E_PORTS } from './support/ports';
import { describeP5Sweep } from './support/p5-sweep-suite';

/** What an assigned-only member holds: every returns and order key the routes ask but `orders.view-all`. */
const ASSIGNED_GRANTS: readonly PermissionKey[] = [
  'orders.view',
  'orders.create',
  'orders.returns.view',
  'orders.returns.create',
  'orders.returns.process',
  'orders.acceptance.record',
  'orders.acceptance.correct',
];

const of = (table: string): string => `SELECT * FROM ${table} WHERE "businessId" = ANY($1::bigint[]) ORDER BY 1, 2, 3`;

/** P5.S3's isolation matrix: every returns and exchange route (`returns-operations.ts`) and table. */
describeP5Sweep<ReturnsRows>('P5 isolation: returns and exchanges stay inside their business and stores', {
  suite: 'p5-returns-isolation',
  port: E2E_PORTS.p5ReturnsIsolation,
  sweep: RETURNS_SWEEP,
  grants: [...ASSIGNED_GRANTS, 'orders.view-all'],
  assignedOnlyGrants: ASSIGNED_GRANTS,
  unknownRows: { ...UNKNOWN_RETURNS_ROWS, accountName: 'no such account' } as ReturnsRows,
  statements: {
    returns: of('return_record'),
    returnItems: of('return_record_item'),
    returnLines: of('return_record_line'),
    orders: of('cod_order'),
    orderLines: of('cod_order_item'),
    parcels: of('parcel'),
  },
  seed: seedReturns,
  ownReads: async ({ http, business, own }) => {
    const page = await asOwner(http, business, 'GET', { path: '/orders/returns' });
    expect(page['items']).toEqual([expect.objectContaining({ id: own.returnId })]);
    const path = `/orders/returns/scan?code=${own.trackingNumber}`;
    const scanned = await asOwner(http, business, 'GET', { path });
    expect(scanned['items']).toEqual([expect.objectContaining({ id: own.returnId })]);
  },
});
