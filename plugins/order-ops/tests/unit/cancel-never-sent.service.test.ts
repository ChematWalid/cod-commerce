import {
  cancelOneOrderRequestSchema,
  cancelOrderRequestSchema,
  ORDER_LOCK_ORDER,
  toBusinessId,
  toSnowflake,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { CancelNeverSentService } from '../../application/cancel-never-sent.service';
import type { OrderActionResult } from '../../application/order-actions.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';

const A = { businessId: toBusinessId('1') };
const ORDER = '1001';
const CALLER: ActionCaller = { scope: A, storeIds: ['1'] };
const PARCELS = [toSnowflake('22'), toSnowflake('5'), toSnowflake('22')];
const CANCELLED = { id: ORDER, status: 'canceled' } as unknown as OrderActionResult;

interface Given {
  readonly status?: 'Confirmed' | 'Cancelled';
  readonly isInDoubt?: boolean;
  readonly answerable?: readonly string[];
  readonly caller?: ActionCaller;
}

function worldOf({ status = 'Confirmed', isInDoubt = true, answerable = ['1'], caller = CALLER }: Given = {}) {
  const orders = new InMemoryOrders();
  orders.add(A, aPendingOrder(ORDER, { status }));
  const steps: string[] = [];
  const service = new CancelNeverSentService({
    orders,
    locks: {
      orderRow: () => (steps.push('orderRows'), Promise.resolve()),
      counters: () => (steps.push('counters'), Promise.resolve()),
    },
    parcels: {
      lock: () => (steps.push('parcelRows'), Promise.resolve()),
      settle: (_scope, id, parcelIds) => {
        steps.push('stock', `never sent ${parcelIds.join('+')} of ${id}`);
        return Promise.resolve(isInDoubt ? () => steps.push('reported') : null);
      },
    },
    actions: {
      cancel: (_caller, _id, request) => (steps.push(`cancel ${request.note ?? ''}`), Promise.resolve(CANCELLED)),
    },
  });
  const cancel = () =>
    service.cancel(caller, ORDER, { note: 'changed mind', neverSentParcelIds: PARCELS }, new Set(answerable));
  return { cancel, steps };
}

describe('cancelling an order whose parcel was never sent (D6143)', () => {
  it('locks in the shared order, settles each parcel once, then cancels, and reports nothing before the commit', async () => {
    const { cancel, steps } = worldOf();

    const { result, reportSettled } = await cancel();

    expect(result).toBe(CANCELLED);
    expect(steps).toEqual([...ORDER_LOCK_ORDER, 'never sent 22+5 of 1001', 'cancel changed mind']);
    reportSettled();
    expect(steps.at(-1)).toBe('reported');
  });

  it('refuses a member who may not answer for parcels of the store, before any lock', async () => {
    const { cancel, steps } = worldOf({ answerable: ['2'] });

    await expect(cancel()).rejects.toMatchObject({ code: C.PARCEL_ANSWER_FORBIDDEN });
    expect(steps).toEqual([]);
  });

  it('answers not found for an order out of reach, whatever the member may answer for', async () => {
    const { cancel, steps } = worldOf({ caller: { ...CALLER, storeIds: ['2'] } });

    await expect(cancel()).rejects.toMatchObject({ code: C.ORDER_NOT_FOUND });
    expect(steps).toEqual([]);
  });

  it('cancels nothing when a parcel is no longer in doubt', async () => {
    const { cancel, steps } = worldOf({ isInDoubt: false });

    await expect(cancel()).rejects.toMatchObject({ code: C.PARCEL_ANSWER_OUTDATED });
    expect(steps.some((step) => step.startsWith('cancel'))).toBe(false);
  });

  it('answers the order as it is when it was cancelled already', async () => {
    const { cancel, steps } = worldOf({ status: 'Cancelled' });

    expect((await cancel()).result).toBe(CANCELLED);
    expect(steps).not.toContain('stock');
  });
});

describe('the body of a cancel', () => {
  it('names parcels only for one order, and never an empty list', () => {
    const named = { neverSentParcelIds: ['5'] };

    expect(cancelOneOrderRequestSchema.safeParse(named).success).toBe(true);
    expect(cancelOneOrderRequestSchema.safeParse({ neverSentParcelIds: [] }).success).toBe(false);
    expect(cancelOrderRequestSchema.safeParse(named).success).toBe(false);
  });
});
