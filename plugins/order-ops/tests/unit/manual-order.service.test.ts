import { ACTIVITY_ACTIONS, type CreateOrderRequest, type TenantScope, toBusinessId, toSnowflake } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { ManualOrderService } from '../../application/create/manual-order.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import type {
  MerchantOrder,
  OrderPlacerPort,
  OrderTotals,
  PlacedOrder,
} from '../../domain/ports/duplicate-order.port';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { InMemoryRequests } from '../fakes/in-memory-requests';

const A = { businessId: toBusinessId('1') };
const caller: ActionCaller = { scope: A, storeIds: ['1'] };
const KEY = '0f9e8d7c-6b5a-4c3d-8e2f-1a0b9c8d7e6f';
const CLIENT = {
  name: 'Amina B.',
  phone: '+213555123456',
  wilayaCode: '16' as const,
  communeOns: '1601',
  address: null,
  deliveryType: 'home' as const,
  note: null,
};
const TOTALS: OrderTotals = { total: 6_100, shipping: 600, discounts: 0, unavailableVariantIds: [], deliveryPriced: true };
const REQUEST: CreateOrderRequest = {
  storeId: toSnowflake('1'),
  orderClient: CLIENT,
  orderItems: [{ variantId: '7', quantity: 2, productId: '70' }],
  expectedTotal: TOTALS.total,
};

/** A placer pricing every cart at `totals` and placing each order under one number, recording both. */
class RecordingPlacer implements OrderPlacerPort {
  totals: OrderTotals = TOTALS;
  readonly quoted: { storeId: string; order: MerchantOrder }[] = [];
  readonly placed: { storeId: string; order: MerchantOrder }[] = [];

  quote(_scope: TenantScope, storeId: string, order: MerchantOrder): Promise<OrderTotals> {
    this.quoted.push({ storeId, order });
    return Promise.resolve(this.totals);
  }

  place(_scope: TenantScope, storeId: string, order: MerchantOrder): Promise<PlacedOrder> {
    this.placed.push({ storeId, order });
    return Promise.resolve({ id: '2002', orderNumber: '#00000002' });
  }
}

describe('ManualOrderService (D4110, D4301)', () => {
  let orders: InMemoryOrders;
  let placer: RecordingPlacer;
  let service: ManualOrderService;

  beforeEach(() => {
    orders = new InMemoryOrders();
    placer = new RecordingPlacer();
    service = new ManualOrderService({ orders, placer, activity: orders, requests: new InMemoryRequests() });
  });

  it('quotes the lines and buyer in the store, without the product ids', async () => {
    // Act
    const totals = await service.quote(caller, REQUEST);

    // Assert
    expect(totals).toEqual(TOTALS);
    expect(placer.quoted).toEqual([
      { storeId: '1', order: { client: CLIENT, lines: [{ variantId: '7', quantity: 2 }] } },
    ]);
  });

  it('places the order at the total the agent saw and records one created activity row', async () => {
    // Act
    const placed = await service.create(caller, REQUEST, KEY);

    // Assert
    expect(placed).toEqual({ id: '2002', orderNumber: '#00000002', status: 'pending' });
    expect(placer.placed).toEqual([
      { storeId: '1', order: { client: CLIENT, lines: [{ variantId: '7', quantity: 2 }] } },
    ]);
    expect(orders.activities).toEqual([
      expect.objectContaining({
        action: ACTIVITY_ACTIONS.ORDER_CREATED,
        storeId: '1',
        diff: { codOrderId: '2002', from: null, to: 'Pending', changedFields: [] },
      }),
    ]);
  });

  it('refuses a total that changed since the agent saw it as order-changed, placing nothing', async () => {
    // Arrange
    placer.totals = { ...TOTALS, total: TOTALS.total + 200 };

    // Act
    const refused = service.create(caller, REQUEST, KEY);

    // Assert
    await expect(refused).rejects.toMatchObject({ code: C.ORDER_CHANGED });
    expect(placer.placed).toEqual([]);
    expect(orders.activities).toEqual([]);
  });

  it("leaves an unorderable cart to the placer's own refusal, whatever total it prices", async () => {
    // Arrange
    placer.totals = { ...TOTALS, total: 0, unavailableVariantIds: ['7'] };

    // Act
    await service.create(caller, REQUEST, KEY);

    // Assert
    expect(placer.placed).toHaveLength(1);
  });

  it('answers a replay of the same key with the placed order, placing and recording nothing more (D4300)', async () => {
    // Arrange
    const first = await service.create(caller, REQUEST, KEY);
    orders.add(A, aPendingOrder(first.id, { orderNumber: first.orderNumber }));

    // Act
    const replay = await service.create(caller, REQUEST, KEY);

    // Assert
    expect(replay).toEqual(first);
    expect([placer.placed.length, orders.activities.length]).toEqual([1, 1]);
  });
});
