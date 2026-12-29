import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { StartParcelActionsService } from '../../application/start-parcel-actions.service';
import type { ParcelCarrier } from '../../domain/ports/parcel-actions.port';
import { PARCEL, SCOPE } from '../fixtures/event-world';

const BY_HAND: ParcelCarrier = { usesNetwork: false, undispatch: true, validation: true, polling: false };
const AWAITING = { ...PARCEL, trackingStatus: 'awaiting-validation' as const };

describe('an action settled in the request', () => {
  it("locks its order with its exchange's original before the parcel, and settles after", async () => {
    const steps: string[] = [];
    const settle = () => Promise.resolve(void steps.push('settle')).then(() => ({ status: 'done' as const }));
    const rule = { check: () => Promise.resolve(null), settle };
    const service = new StartParcelActionsService<RequestContext>({
      reach: {
        requesterOf: () => Promise.resolve('1'),
        run: (_ctx, _need, work) => work({ scope: SCOPE, of: (ids) => Promise.resolve(new Set(ids)) }),
      },
      parcels: {
        ofOrders: () => Promise.resolve([AWAITING]),
        lock: () => Promise.resolve(void steps.push('parcel')).then(() => AWAITING),
      },
      carriers: { of: () => Promise.resolve(new Map([[PARCEL.carrierAccountId, BY_HAND]])) },
      orders: {
        lockWithOriginals: (_scope, parcels) =>
          Promise.resolve(void steps.push(...parcels.map(({ codOrderId }) => `order ${codOrderId} with its original`))),
        ended: () => Promise.resolve(false),
      },
      queued: { start: () => Promise.resolve({ batchId: null, alreadyOpen: [] }) },
      rules: { undispatch: rule, validate: rule, refresh: rule },
      signals: { settledInline: () => undefined },
      now: () => new Date(0),
    });

    const { results } = await service.start({} as RequestContext, 'validate', [PARCEL.codOrderId]);

    expect(results).toEqual([{ id: PARCEL.codOrderId, status: 'done' }]);
    expect(steps).toEqual([`order ${PARCEL.codOrderId} with its original`, 'parcel', 'settle']);
  });
});
