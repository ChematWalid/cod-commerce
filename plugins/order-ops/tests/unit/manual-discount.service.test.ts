import { type ManualDiscount, toBusinessId, type TenantScope } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionStores } from '../../api/action-stores';
import { OrderDiscounts } from '../../api/discounts/order-discounts';
import type { ActionCaller } from '../../application/action-caller';
import {
  type ManualDiscountRows,
  ManualDiscountService,
  type NewManualDiscount,
} from '../../application/discounts/manual-discount.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderTotalChangedError } from '../../domain/edit/errors';
import type { OrderKey } from '../../domain/ports/order-detail.port';
import { anEditableOrder, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { countsOf, recordingSignals } from '../fakes/recording-order-signals';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const caller: ActionCaller = { scope: A, storeIds: ['1'] };

/** The code a refused call throws with. */
const codeOf = async (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => 'ok',
    (error: unknown) => (error as { code?: unknown }).code,
  );

/** Discount rows in memory, keyed by order; ids count up from 1. */
class InMemoryDiscountRows implements ManualDiscountRows {
  readonly rows: (NewManualDiscount & { id: string })[] = [];

  constructor(private readonly writes: string[]) {}

  totalOf(_scope: TenantScope, order: OrderKey): Promise<number> {
    const mine = this.rows.filter((row) => row.storeId === order.storeId && row.codOrderId === order.id);
    return Promise.resolve(mine.reduce((sum, row) => sum + row.amount, 0));
  }

  add(_scope: TenantScope, discount: NewManualDiscount): Promise<ManualDiscount> {
    this.writes.push('row');
    const id = String(this.rows.length + 1);
    this.rows.push({ ...discount, id });
    const { amount, note, actorId } = discount;
    return Promise.resolve({ id, amount, note, actorId: String(actorId), createdAt: new Date(0) });
  }

  remove(_scope: TenantScope, order: OrderKey, id: string): Promise<number | null> {
    const index = this.rows.findIndex((row) => row.id === id && row.codOrderId === order.id);
    if (index < 0) return Promise.resolve(null);
    this.writes.push('row');
    const [removed] = this.rows.splice(index, 1);
    return Promise.resolve(removed?.amount ?? null);
  }
}

describe('ManualDiscountService (D4303)', () => {
  let ports: InMemoryEditPorts;
  let rows: InMemoryDiscountRows;
  let service: ManualDiscountService;
  let recording: ReturnType<typeof recordingSignals>;
  let api: OrderDiscounts;

  beforeEach(() => {
    const orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001', { orderId: '91001' }));
    orders.add(A, aPendingOrder('1002', { orderId: '91002' }));
    ports = new InMemoryEditPorts();
    // The engine took 200 off: goods 2,500 − 200 + 600 shipping.
    ports.order = anEditableOrder({ total: 2_900, discountTotal: 200 });
    ports.locked = { ...ports.locked, quoteDiscounts: JSON.stringify([{ amount: 200, offerId: '501' }]) };
    rows = new InMemoryDiscountRows(ports.writes);
    service = new ManualDiscountService({
      orders,
      projection: ports,
      editor: ports,
      rows,
      timeline: ports,
      publisher: ports,
      administrator: { idOf: () => Promise.resolve(42) },
    });
    recording = recordingSignals();
    const stores = {
      run: (_ctx: unknown, _permission: string, work: (c: ActionCaller) => Promise<unknown>) => work(caller),
    } as unknown as ActionStores;
    api = new OrderDiscounts(service, stores, recording.signals);
  });

  it('takes exactly the amount off the stored total, after the engine discounts, without re-pricing', async () => {
    // Act
    const added = await service.add(caller, '1001', { amount: 500, note: 'Late delivery', expectedTotal: 2_900 });

    // Assert
    expect(added.totals).toEqual({ goods: 2_500, shipping: 600, discounts: 700, total: 2_400 });
    expect(added.discount).toMatchObject({ id: '1', amount: 500, note: 'Late delivery', actorId: '42' });
    expect(ports.writes).toEqual(['lock', 'row', 'vendure', 'save', 'timeline', 'outbox']);
    expect(ports.requests).toEqual([]);
    expect(ports.applied[0]).toMatchObject({ quotedShipping: 600, expectedTotal: 2_400, packs: null });
    expect(ports.saved[0]?.items).toBeNull();
    expect(JSON.parse(ports.applied[0]?.quoteDiscounts ?? '')).toEqual([
      { amount: 200, offerId: '501' },
      { amount: 500, kind: 'manual' },
    ]);
    expect(ports.saved[0]?.fields).toMatchObject({ total: 2_400, discountTotal: 700, hasDiscount: true });
  });

  it('replaces the manual item on a second discount, so the sum is applied once', async () => {
    // Arrange
    await service.add(caller, '1001', { amount: 500, note: 'First', expectedTotal: 2_900 });
    ports.order = anEditableOrder({ total: 2_400, discountTotal: 700 });
    ports.locked = { ...ports.locked, quoteDiscounts: ports.applied[0]?.quoteDiscounts ?? null };

    // Act
    const added = await service.add(caller, '1001', { amount: 300, note: 'Second', expectedTotal: 2_400 });

    // Assert
    expect(added.totals.total).toBe(2_100);
    expect(JSON.parse(ports.applied[1]?.quoteDiscounts ?? '')).toEqual([
      { amount: 200, offerId: '501' },
      { amount: 800, kind: 'manual' },
    ]);
  });

  it('records a numbers-only timeline edit row and order.edited', async () => {
    // Act
    await service.add(caller, '1001', { amount: 500, note: 'Late delivery', expectedTotal: 2_900 });

    // Assert
    expect(ports.entries[0]).toMatchObject({
      kind: 'edit',
      actorId: 42,
      payload: {
        changedFields: ['manualDiscount', 'total'],
        totalBefore: 2_900,
        totalAfter: 2_400,
        manualDiscount: 500,
      },
    });
    expect(JSON.stringify(ports.entries[0])).not.toContain('Late delivery');
    expect(ports.published).toEqual([
      { orderId: '91001', codOrderId: '1001', storeId: '1', totalBefore: 2_900, totalAfter: 2_400 },
    ]);
  });

  it('refuses a discount above the goods after the engine discounts, so the buyer still pays the shipping', async () => {
    // Act
    const refused = await codeOf(
      service.add(caller, '1001', { amount: 2_301, note: 'Too much', expectedTotal: 2_900 }),
    );
    rows.rows.length = 0; // the refusal rolls its row back with the transaction
    const fits = await service.add(caller, '1001', { amount: 2_300, note: 'All goods', expectedTotal: 2_900 });

    // Assert
    expect(refused).toBe(C.MANUAL_DISCOUNT_EXCEEDS_GOODS);
    expect(fits.totals.total).toBe(600);
  });

  it.each(['Shipped', 'Delivered', 'Cancelled'] as const)('refuses a discount once the order is %s', async (status) => {
    // Arrange
    ports.order = anEditableOrder({ status });

    // Act
    const code = await codeOf(service.add(caller, '1001', { amount: 100, note: 'Late', expectedTotal: 2_900 }));

    // Assert
    expect(code).toBe(C.ORDER_NOT_EDITABLE);
    expect(ports.applied).toEqual([]);
  });

  it('refuses a discount once a fulfilment holds the units, or the payment is settled', async () => {
    // Arrange
    ports.locked = { ...ports.locked, hasLiveFulfilment: true };
    const dispatched = await codeOf(service.add(caller, '1001', { amount: 100, note: 'Late', expectedTotal: 2_900 }));
    ports.locked = { ...ports.locked, hasLiveFulfilment: false, paymentEditable: false };

    // Act
    const settled = await codeOf(service.add(caller, '1001', { amount: 100, note: 'Late', expectedTotal: 2_900 }));

    // Assert
    expect([dispatched, settled]).toEqual([C.ORDER_NOT_EDITABLE, C.EDIT_PAYMENT_LOCKED]);
  });

  it('gives a removed discount back and restores the total', async () => {
    // Arrange
    await service.add(caller, '1001', { amount: 500, note: 'Late delivery', expectedTotal: 2_900 });
    ports.order = anEditableOrder({ total: 2_400, discountTotal: 700 });
    ports.locked = { ...ports.locked, quoteDiscounts: ports.applied[0]?.quoteDiscounts ?? null };

    // Act
    const totals = await service.remove(caller, '1001', '1', 2_400);

    // Assert
    expect(totals).toEqual({ goods: 2_500, shipping: 600, discounts: 200, total: 2_900 });
    expect(JSON.parse(ports.applied[1]?.quoteDiscounts ?? '')).toEqual([{ amount: 200, offerId: '501' }]);
    expect(rows.rows).toEqual([]);
  });

  it('refuses a discount asked on a stale total with the stored totals, so a retry never takes it off twice', async () => {
    // Arrange: the first click was applied; the fake keeps the order, so give it the total the first click left.
    await service.add(caller, '1001', { amount: 500, note: 'Late delivery', expectedTotal: 2_900 });
    ports.order = anEditableOrder({ total: 2_400, discountTotal: 700 });
    const writes = ports.writes.length;

    // Act
    const retried = await service
      .add(caller, '1001', { amount: 500, note: 'Late delivery', expectedTotal: 2_900 })
      .catch((error: unknown) => error);
    const removed = await service.remove(caller, '1001', '1', 2_900).catch((error: unknown) => error);

    // Assert
    expect(retried).toBeInstanceOf(OrderTotalChangedError);
    expect((retried as OrderTotalChangedError).preview).toMatchObject({ after: { total: 2_400 }, delta: 0 });
    expect(removed).toBeInstanceOf(OrderTotalChangedError);
    expect(rows.rows).toHaveLength(1);
    expect(ports.writes.slice(writes)).toEqual(['lock', 'lock']);
  });

  it('keeps a typed shipping price as the shipping of the totals it reports', async () => {
    // Arrange: an agent typed 400 for the delivery; the stored total is 2,500 − 200 + 400.
    ports.order = anEditableOrder({ total: 2_700, discountTotal: 200, shippingPriceSource: 'manual' });
    ports.locked = { ...ports.locked, quotedShipping: 400 };

    // Act
    const added = await service.add(caller, '1001', { amount: 100, note: 'Late', expectedTotal: 2_700 });

    // Assert
    expect(added.totals).toEqual({ goods: 2_500, shipping: 400, discounts: 300, total: 2_600 });
    expect(ports.applied[0]).toMatchObject({ quotedShipping: 400, expectedTotal: 2_600 });
  });

  it("answers not found for a discount of another order, and for another business's order", async () => {
    // Arrange
    rows.rows.push({ id: '9', codOrderId: '1002', storeId: '1', amount: 100, note: 'Other', actorId: 42 });

    // Act
    const otherOrder = await codeOf(service.remove(caller, '1001', '9', 2_900));
    const otherBusiness = await codeOf(
      service.add({ ...caller, scope: B }, '1001', { amount: 100, note: 'X', expectedTotal: 2_900 }),
    );

    // Assert
    expect([otherOrder, otherBusiness]).toEqual([C.MANUAL_DISCOUNT_NOT_FOUND, C.ORDER_NOT_FOUND]);
    expect(rows.rows).toHaveLength(1);
    expect(ports.applied).toEqual([]);
  });

  it('counts an add, a remove and a refused remove by operation and outcome, at the API', async () => {
    // Act
    const ctx = {} as RequestContext;
    await api.add(ctx, '1001', { amount: 500, note: 'Late delivery', expectedTotal: 2_900 });
    await api.remove(ctx, '1001', '1', { expectedTotal: '2900' }).catch(() => undefined);
    await api.remove(ctx, '1001', '99', { expectedTotal: '2900' }).catch(() => undefined);

    // Assert
    expect(countsOf(recording.recorded, M.manualDiscounts)).toEqual([
      [{ op: 'add', outcome: 'ok' }, 1],
      [{ op: 'remove', outcome: 'ok' }, 1],
      [{ op: 'remove', outcome: `refused:${C.MANUAL_DISCOUNT_NOT_FOUND}` }, 1],
    ]);
  });
});
