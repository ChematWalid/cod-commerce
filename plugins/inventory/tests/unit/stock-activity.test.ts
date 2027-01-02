import type { ClientIpResolver } from '@cod/plugin-rate-limit';
import type { ActivityRecordEvent } from '@cod/plugin-rbac/member-access';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { ACTIVITY_ACTIONS as A, toBusinessId } from '@cod/shared';
import { type EventBus, RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { StockActivityAdapter } from '../../infrastructure/stock-activity.adapter';

const CALLER = {
  scope: new RequestTenantScope(RequestContext.empty(), toBusinessId('9')),
  storeId: '5',
  actorId: null,
};
type Record = (activity: StockActivityAdapter) => Promise<void>;

const RECORDS: readonly (readonly [string, Record])[] = [
  [
    'stock',
    (activity) =>
      activity.record(CALLER, {
        ...{ action: A.STOCK_ADJUSTED, variant: { variantId: '42', name: 'Cap' }, summary: 'Stock adjusted: Cap' },
      }),
  ],
  [
    'a location',
    (activity) =>
      activity.recordLocation(CALLER, { action: A.LOCATION_CREATED, locationId: '8', name: 'Depot', summary: 'New' }),
  ],
  [
    'packaging',
    (activity) => activity.recordPackaging(CALLER, { action: A.PACKAGING_CREATED, packagingId: '7', name: 'Box' }),
  ],
  [
    'a sheet',
    (activity) =>
      activity.recordSheet(CALLER, { action: A.STOCK_EXPORTED, sheetId: '6', summary: 'Exported', rowCount: 1 }),
  ],
];

describe('an activity entry of the inventory', () => {
  it.each(RECORDS)('of %s names the business alone, so that it needs no request', async (_of, record) => {
    const publish = vi.fn<(event: ActivityRecordEvent) => Promise<void>>(() => Promise.resolve());

    await record(new StockActivityAdapter({ publish } as unknown as EventBus, {} as ClientIpResolver));

    const [[event] = []] = publish.mock.calls;
    expect(event?.scope).toEqual({ businessId: '9' });
    expect(event?.scope).not.toBeInstanceOf(RequestTenantScope);
  });
});
