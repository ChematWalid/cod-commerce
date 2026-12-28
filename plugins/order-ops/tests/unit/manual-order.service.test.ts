import { ACTIVITY_ACTIONS, type CreateOrderRequest, type TenantScope, toBusinessId, toSnowflake } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { ManualOrderService } from '../../application/create/manual-order.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import type { CreatedOrder } from '../../domain/ports/creator-assignment.port';
import type { MerchantOrder, OrderPlacerPort, OrderTotals, PlacedOrder } from '../../domain/ports/duplicate-order.port';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { InMemoryRequests } from '../fakes/in-memory-requests';
import { countsOf, recordingSignals } from '../fakes/recording-order-signals';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';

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
const PACK_LINE = { variantId: '90', quantity: 1, contents: [{ variantId: '31', quantity: 1 }] };
const TOTALS: OrderTotals = {
  total: 6_100,
  shipping: 600,
  discounts: 0,
  unavailableVariantIds: [],
  packProblems: [],
  deliveryPriced: true,
};
const REQUEST: CreateOrderRequest = {
  storeId: toSnowflake('1'),
  orderClient: CLIENT,
  orderItems: [{ variantId: '7', quantity: 2, productId: '70' }, PACK_LINE],
  expectedTotal: TOTALS.total,
};

/** A placer pricing and placing every cart at `totals` under one number, recording both. */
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
    return Promise.resolve({ id: '2002', orderNumber: '#00000002', total: this.totals.total });
  }
}

describe('ManualOrderService (D4110, D4301)', () => {
  let orders: InMemoryOrders;
  let placer: RecordingPlacer;
  let service: ManualOrderService;
  let recording: ReturnType<typeof recordingSignals>;
  let creators: CreatedOrder[];

  beforeEach(() => {
    orders = new InMemoryOrders();
    placer = new RecordingPlacer();
    creators = [];
    service = new ManualOrderService({
      orders,
      placer,
      activity: orders,
      requests: new InMemoryRequests(),
      signals: (recording = recordingSignals()).signals,
      creator: { assignCreator: (_scope, order) => Promise.resolve(void creators.push(order)) },
    });
  });

  it('quotes the lines and buyer in the store, without the product ids', async () => {
    // Act
    const totals = await service.quote(caller, REQUEST);

    // Assert
    expect(totals).toEqual(TOTALS);
    expect(placer.quoted).toEqual([
      { storeId: '1', order: { client: CLIENT, lines: [{ variantId: '7', quantity: 2, contents: null }, PACK_LINE] } },
    ]);
  });

  it('places the order at the total the agent saw and records one created activity row', async () => {
    // Act
    const placed = await service.create(caller, REQUEST, KEY);

    // Assert
    expect(placed).toEqual({ id: '2002', orderNumber: '#00000002', status: 'pending' });
    expect(placer.placed).toEqual([
      { storeId: '1', order: { client: CLIENT, lines: [{ variantId: '7', quantity: 2, contents: null }, PACK_LINE] } },
    ]);
    expect(orders.activities).toEqual([
      expect.objectContaining({
        action: ACTIVITY_ACTIONS.ORDER_CREATED,
        storeId: '1',
        diff: { codOrderId: '2002', from: null, to: 'Pending', changedFields: [] },
      }),
    ]);
  });

  it('refuses an order placed at another total than the agent saw as order-total-changed, recording nothing', async () => {
    // Arrange
    placer.totals = { ...TOTALS, total: TOTALS.total + 200 };

    // Act
    const refused = service.create(caller, REQUEST, KEY);

    // Assert
    await expect(refused).rejects.toMatchObject({ code: C.ORDER_TOTAL_CHANGED });
    expect(placer.quoted).toEqual([]);
    expect(orders.activities).toEqual([]);
    expect(creators).toEqual([]);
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
    expect(creators).toEqual([{ codOrderId: first.id, storeId: '1' }]);
  });

  it('counts a create, its replay and a refused total as dashboard orders, each timed', async () => {
    // Arrange
    const first = await service.create(caller, REQUEST, KEY);
    orders.add(A, aPendingOrder(first.id, { orderNumber: first.orderNumber }));

    // Act
    await service.create(caller, REQUEST, KEY);
    placer.totals = { ...TOTALS, total: TOTALS.total + 200 };
    await service
      .create(caller, { ...REQUEST, expectedTotal: 1 }, '1a2b3c4d-0000-4000-8000-000000000001')
      .catch(() => undefined);

    // Assert
    expect(countsOf(recording.recorded, M.dashboardOrders)).toEqual([
      [{ source: 'create', outcome: 'ok' }, 1],
      [{ source: 'create', outcome: 'replay' }, 1],
      [{ source: 'create', outcome: `refused:${C.ORDER_TOTAL_CHANGED}` }, 1],
    ]);
    expect(countsOf(recording.recorded, M.placementDuration)).toHaveLength(3);
  });
});
