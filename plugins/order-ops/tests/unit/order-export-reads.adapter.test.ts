import type { TownDirectory } from '@cod/plugin-geo';
import type { CodOrderReader } from '@cod/plugin-order-intake';
import { orderListQuerySchema, type PermissionKey, toBusinessId, type TrackingListQuery } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { exportColumnsOf } from '../../domain/order-export';
import type { ExportActorAccess } from '../../infrastructure/export-actor-access';
import type { ExportCarrierNames } from '../../infrastructure/export-carrier-names';
import type { OrderListAdapter } from '../../infrastructure/order-list.adapter';
import { OrderExportReadsAdapter } from '../../infrastructure/order-export-reads.adapter';

const PAYOUT_KEY = 'finance.carrier-cash.view';
const CTX = {
  request: { channelId: 3 } as RequestContext,
  businessId: toBusinessId('9101'),
  job: { storeId: '11', administratorId: 5 },
};

const mayStillExport = (
  { hasColumn = false, tracking = {} }: { hasColumn?: boolean; tracking?: TrackingListQuery },
  ...heldOnEveryStore: PermissionKey[]
): Promise<boolean> => {
  const access = {
    holdsWholeStore: () => Promise.resolve(true),
    holdsOnEveryStore: (...[, , , key]: Parameters<ExportActorAccess['holdsOnEveryStore']>) =>
      Promise.resolve(heldOnEveryStore.includes(key)),
  };
  const adapter = new OrderExportReadsAdapter(
    {} as OrderListAdapter,
    {} as CodOrderReader,
    {} as TownDirectory,
    access as unknown as ExportActorAccess,
    {} as ExportCarrierNames,
  );
  return adapter.mayStillExport(CTX, {
    template: 'cash-reconciliation',
    columns: [...exportColumnsOf('cash-reconciliation', hasColumn)],
    query: orderListQuerySchema.parse({}),
    tracking,
    header: [],
    script: 'fr',
  });
};

describe('an export worker whose requester sees the whole store', () => {
  it.each([
    ['column', { hasColumn: true }],
    ['filter', { tracking: { payout: 'paid' as const } }],
  ])('needs the carrier cash of every store for the payout %s', async (_by, asked) => {
    expect(await mayStillExport(asked)).toBe(false);
    expect(await mayStillExport(asked, PAYOUT_KEY)).toBe(true);
  });

  it('needs no finance key for an export without the payout', async () => {
    expect(await mayStillExport({})).toBe(true);
  });
});
