import { type AssignmentSettings, DISTRIBUTION_DEFAULTS } from '@cod/shared';
import type { AssignmentOrderFacts } from '../../domain/ports/assignment-orders.port';

/** Sunday 2026-06-07 11:00 in Algiers (UTC+1), inside the default 09:00–18:00. */
export const NOW = new Date('2026-06-07T10:00:00.000Z');
export const MINUTE = 60_000;
export const ago = (minutes: number): Date => new Date(NOW.getTime() - minutes * MINUTE);
export const RECLAIM_ON: AssignmentSettings = {
  ...DISTRIBUTION_DEFAULTS,
  mode: 'evenly',
  reclaimMinutes: 30,
  maxHops: 3,
};

/** A `Pending` order member '1' has held untouched for 60 minutes, unless `overrides` says otherwise. */
export const stale = (codOrderId: string, overrides: Partial<AssignmentOrderFacts> = {}): AssignmentOrderFacts => ({
  codOrderId,
  storeId: '10',
  status: 'Pending',
  isSpam: false,
  assigneeId: '1',
  assignedAt: ago(60),
  hops: 0,
  flagged: false,
  lastTouchedAt: null,
  createdAt: ago(600),
  wilayaCode: '16',
  source: 'storefront',
  total: 5000,
  productIds: [],
  ...overrides,
});
