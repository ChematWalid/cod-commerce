import { ACTIVITY_ACTIONS, toBusinessId, type TenantScope } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { DuplicateOrderService } from '../../application/duplicate-order.service';
import { PreConfirmService } from '../../application/pre-confirm.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import type {
  MerchantOrder,
  OrderCopy,
  OrderCopyPort,
  OrderPlacerPort,
  OrderTotals,
  PlacedOrder,
} from '../../domain/ports/duplicate-order.port';
import type { CreatedOrder } from '../../domain/ports/creator-assignment.port';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { InMemoryRequests } from '../fakes/in-memory-requests';
import { recordingSignals } from '../fakes/recording-order-signals';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const caller: ActionCaller = { scope: A, storeIds: ['1'] };
const CLIENT = {
  name: 'Amina B.',
  phone: '+213555123456',
  wilayaCode: '16' as const,
  communeOns: '1601',
  address: null,
  deliveryType: 'home' as const,
  note: null,
};
const COPY: OrderCopy = {
  orderNumber: '#00000001',
  total: 5_500,
  client: CLIENT,
  lines: [
    { variantId: '7', productId: '70', quantity: 2, kind: 'cart', contents: null },
    { variantId: '7', productId: '70', quantity: 1, kind: 'gift', contents: null },
    { variantId: '8', productId: '80', quantity: 1, kind: 'addon', contents: null },
  ],
};

const KEY = '0f9e8d7c-6b5a-4c3d-8e2f-1a0b9c8d7e6f';
const PACK_LINE = { variantId: '90', quantity: 1, contents: [{ variantId: '31', quantity: 1 }] };
const TOTALS = {
  total: 6_100,
  shipping: 600,
  discounts: 0,
  unavailableVariantIds: [],
  packProblems: [],
  deliveryPriced: true,
};

/** A placer that prices every cart at today's totals and places each order under the next number, recording both. */
class RecordingMerchantOrders implements OrderCopyPort, OrderPlacerPort {
  readonly quoted: MerchantOrder[] = [];
  readonly placed: { storeId: string; order: MerchantOrder }[] = [];
  copy = COPY;

  find(scope: TenantScope, id: string): Promise<OrderCopy | null> {
    return Promise.resolve(scope.businessId === A.businessId && id === '1001' ? this.copy : null);
  }

  quote(_scope: TenantScope, _storeId: string, order: MerchantOrder): Promise<OrderTotals> {
    this.quoted.push(order);
    return Promise.resolve(TOTALS);
  }

  place(_scope: TenantScope, storeId: string, order: MerchantOrder): Promise<PlacedOrder> {
    this.placed.push({ storeId, order });
    return Promise.resolve({ id: '2002', orderNumber: '#00000002', total: TOTALS.total });
  }
}

describe('DuplicateOrderService (D4110)', () => {
  let orders: InMemoryOrders;
  let merchant: RecordingMerchantOrders;
  let service: DuplicateOrderService;
  let creators: CreatedOrder[];

  beforeEach(() => {
    orders = new InMemoryOrders();
    merchant = new RecordingMerchantOrders();
    creators = [];
    const requests = new InMemoryRequests();
    service = new DuplicateOrderService({
      orders,
      copies: merchant,
      placer: merchant,
      activity: orders,
      requests,
      signals: recordingSignals().signals,
      creator: { assignCreator: (_scope, order) => Promise.resolve(void creators.push(order)) },
    });
    orders.add(A, aPendingOrder('1001', { carrierAccountId: '88' }));
  });

  it('prefills the buyer and the cart with gifts folded back and add-ons dropped, both totals and its carrier', async () => {
    // Act
    const prefill = await service.prefill(caller, '1001');

    // Assert
    expect(prefill).toEqual({
      client: CLIENT,
      items: [{ variantId: '7', productId: '70', quantity: 3, contents: null }],
      deliveryAgentId: '88',
      original: { total: 5_500 },
      calculated: TOTALS,
      copiedFrom: '#00000001',
    });
    expect(merchant.quoted).toEqual([{ client: CLIENT, lines: prefill.items }]);
  });

  it("places the sent buyer and lines, with what is in a pack, in the source order's store and records one activity row", async () => {
    // Act
    const placed = await service.duplicate(
      caller,
      '1001',
      {
        orderClient: CLIENT,
        orderItems: [{ variantId: '7', quantity: 2, productId: '70' }, PACK_LINE],
      },
      KEY,
    );

    // Assert
    expect(placed).toEqual({ id: '2002', orderNumber: '#00000002', status: 'pending' });
    expect(merchant.placed).toEqual([
      {
        storeId: '1',
        order: {
          client: CLIENT,
          lines: [{ variantId: '7', quantity: 2, contents: null }, PACK_LINE],
          carrierAccountId: '88',
        },
      },
    ]);
    expect(orders.activities).toEqual([
      expect.objectContaining({
        action: ACTIVITY_ACTIONS.ORDER_CREATED,
        storeId: '1',
        diff: { codOrderId: '2002', from: null, to: 'Pending', changedFields: [] },
      }),
    ]);
  });

  it("prefills no carrier for a source without one, and leaves the copy to the store's default", async () => {
    // Arrange
    const source = await orders.find(A, ['1'], '1001');
    Object.assign(source ?? {}, { carrierAccountId: null });
    const body = { orderClient: CLIENT, orderItems: [{ variantId: '7', quantity: 1 }] };

    // Act
    const prefill = await service.prefill(caller, '1001');
    await service.duplicate(caller, '1001', body, KEY);

    // Assert
    expect(prefill.deliveryAgentId).toBeNull();
    expect(merchant.placed[0]?.order).not.toHaveProperty('carrierAccountId');
  });

  it("refuses another business's or store's order as not found and places nothing", async () => {
    // Arrange
    orders.add(B, aPendingOrder('3003'));
    orders.add(A, aPendingOrder('4004', { storeId: '2' }));
    const body = { orderClient: CLIENT, orderItems: [{ variantId: '7', quantity: 1 }] };

    // Act
    const answers = await Promise.allSettled([
      service.duplicate(caller, '3003', body, KEY),
      service.duplicate(caller, '4004', body, KEY),
      service.prefill(caller, '3003'),
    ]);

    // Assert
    expect(
      answers.map((answer) => (answer.status === 'rejected' ? (answer.reason as { code: string }).code : 'ok')),
    ).toEqual([C.ORDER_NOT_FOUND, C.ORDER_NOT_FOUND, C.ORDER_NOT_FOUND]);
    expect(merchant.placed).toEqual([]);
    expect(orders.activities).toEqual([]);
  });

  it('runs the hooks of an exchange around the placement, once per key, with the account they answer (B1)', async () => {
    // Arrange
    const body = { orderClient: CLIENT, orderItems: [{ variantId: '7', quantity: 2 }], returned: [{ itemId: '1' }] };
    const others = { ...body, returned: [{ itemId: '2' }] };
    const steps: string[] = [];
    const exchange = {
      key: KEY,
      beforePlace: () => {
        steps.push(`before ${String(merchant.placed.length)}`);
        return Promise.resolve({ carrierAccountId: '99' });
      },
      afterPlace: ({ id, total }: PlacedOrder) => {
        steps.push(`after ${id} ${String(total)}`);
        return Promise.resolve();
      },
    };
    const first = await service.exchange(caller, '1001', body, exchange);
    orders.add(A, aPendingOrder(first.id, { orderNumber: first.orderNumber }));

    // Act
    const replay = await service.exchange(caller, '1001', body, exchange);
    const otherGoods = service.exchange(caller, '1001', others, exchange);
    const asDuplicate = service.duplicate(caller, '1001', body, KEY);

    // Assert
    expect(replay).toEqual(first);
    await expect(otherGoods).rejects.toMatchObject({ code: C.IDEMPOTENCY_KEY_REUSED });
    await expect(asDuplicate).rejects.toMatchObject({ code: C.IDEMPOTENCY_KEY_REUSED });
    expect(steps).toEqual(['before 0', 'after 2002 6100']);
    expect(merchant.placed.map(({ order }) => order.carrierAccountId)).toEqual(['99']);
    expect(orders.activities).toMatchObject([{ summary: 'Order placed in exchange for #00000001' }]);
  });

  it('places nothing when an exchange is refused before it', async () => {
    // Arrange
    const refusal = new Error('refused');
    const exchange = { key: KEY, beforePlace: () => Promise.reject(refusal), afterPlace: () => Promise.resolve() };
    const body = { orderClient: CLIENT, orderItems: [{ variantId: '7', quantity: 2 }] };

    // Act
    const answer = service.exchange(caller, '1001', body, exchange);

    // Assert
    await expect(answer).rejects.toBe(refusal);
    expect([merchant.placed, orders.activities, creators]).toEqual([[], [], []]);
  });

  it('quotes the sent buyer and lines at the store of the order, and places nothing', async () => {
    // Act
    const quoted = await service.quote(caller, '1001', {
      orderClient: CLIENT,
      orderItems: [{ variantId: '7', quantity: 2, productId: '70' }],
    });

    // Assert
    expect(quoted).toEqual(TOTALS);
    expect(merchant.quoted).toEqual([{ client: CLIENT, lines: [{ variantId: '7', quantity: 2, contents: null }] }]);
    expect(merchant.placed).toEqual([]);
  });

  it('answers a replay of the same key with the placed order, placing and recording nothing more (D4300)', async () => {
    // Arrange
    const body = { orderClient: CLIENT, orderItems: [{ variantId: '7', quantity: 2 }] };
    const first = await service.duplicate(caller, '1001', body, KEY);
    orders.add(A, aPendingOrder(first.id, { orderNumber: first.orderNumber }));

    // Act
    const replay = await service.duplicate(caller, '1001', body, KEY);

    // Assert
    expect(replay).toEqual(first);
    expect(merchant.placed).toHaveLength(1);
    expect(orders.activities).toHaveLength(1);
    expect(creators).toEqual([{ codOrderId: first.id, storeId: '1' }]);
  });
});

describe('PreConfirmService (D4105)', () => {
  it('answers the warnings and the block without the failure text, and moves nothing', async () => {
    // Arrange
    const orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001'));
    const warning = { checkId: 'stock', message: 'Low stock', lines: ['7'] };
    orders.preConfirmOutcome = {
      warnings: [warning],
      blocked: { checkId: 'broken', reason: C.PRE_CONFIRM_CHECK_FAILED, failure: 'db down' },
    };
    const service = new PreConfirmService({ orders, preConfirm: orders });

    // Act
    const view = await service.check(caller, '1001');

    // Assert
    expect(view).toEqual({ warnings: [warning], blocked: { checkId: 'broken', reason: C.PRE_CONFIRM_CHECK_FAILED } });
    expect(orders.moves).toEqual([]);
  });

  it('refuses an order a confirm cannot reach as not pending, running no check, and looks ahead on a scheduled one', async () => {
    // Arrange
    const orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001', { status: 'Confirmed' }));
    orders.add(A, aPendingOrder('1002', { status: 'Scheduled' }));
    const service = new PreConfirmService({ orders, preConfirm: orders });

    // Act
    const [confirmed, scheduled] = await Promise.allSettled([
      service.check(caller, '1001'),
      service.check(caller, '1002'),
    ]);

    // Assert
    expect(confirmed).toMatchObject({ status: 'rejected', reason: { code: C.ORDER_NOT_PENDING } });
    expect(scheduled).toMatchObject({ status: 'fulfilled' });
    expect(orders.preConfirmRuns).toBe(1);
  });
});
