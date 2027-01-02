import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { anEditableOrder, anEditCaller, anEditInput, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { recordingSignals } from '../fakes/recording-order-signals';

const caller = anEditCaller({ discountStoreIds: ['1'] });
const CHARGED = { price: 600, isTyped: false };
const TYPED = { shippingPrice: 300, shippingPriceSource: 'manual' } as const;
const { client } = anEditInput(1, 0);

describe('the delivery price an edit agrees to keep', () => {
  let ports: InMemoryEditPorts;
  let service: OrderEditService;

  beforeEach(() => {
    const orders = new InMemoryOrders();
    orders.add({ businessId: toBusinessId('1') }, aPendingOrder('1001', { orderId: '91001' }));
    ports = new InMemoryEditPorts();
    service = new OrderEditService({
      ...{ orders, projection: ports, linked: ports, editor: ports, repricer: ports, discounts: ports },
      ...{ timeline: ports, publisher: ports, ids: ports, signals: recordingSignals().signals },
      administrator: { idOf: () => Promise.resolve(42) },
    });
  });

  it('is what the order charges, for the same place', async () => {
    await service.preview(caller, '1001', anEditInput(2, 0));

    expect(ports.requests[0]?.agreedDelivery).toEqual({ current: CHARGED, next: CHARGED });
  });

  it.each([
    ['wilaya', { wilayaCode: '31' as const, communeOns: '3101' }],
    ['commune', { communeOns: '1602' }],
    ['delivery type', { deliveryType: 'stopdesk' as const }],
  ])('is none for another %s, even with a price typed', async (_what, moved) => {
    await service.preview(caller, '1001', anEditInput(1, 0, { client: { ...client, ...moved } }));
    await service.preview(caller, '1001', anEditInput(1, 0, { client: { ...client, ...moved }, ...TYPED }));

    expect(ports.requests.map(({ agreedDelivery }) => agreedDelivery.next)).toEqual([null, null]);
  });

  it('is the price staff types, and none once they ask for the quote again', async () => {
    await service.preview(caller, '1001', anEditInput(1, 0, TYPED));
    ports.order = anEditableOrder({ shippingPriceSource: 'manual' });
    await service.preview(caller, '1001', anEditInput(1, 0, { shippingPriceSource: 'quote' }));

    expect(ports.requests.map(({ agreedDelivery }) => agreedDelivery)).toEqual([
      { current: CHARGED, next: { price: 300, isTyped: true } },
      { current: { price: 600, isTyped: true }, next: null },
    ]);
  });

  it.each([
    ['another place', { communeOns: '1602' }, C.DELIVERY_UNAVAILABLE],
    ['the same place', { phone: '+213555000111' }, C.EDIT_DELIVERY_UNPRICED],
  ])('refuses %s without a price, in the preview and the save alike', async (_what, changed, code) => {
    ports.hasDeliveryPrice = false;
    const input = anEditInput(1, 3_100, { client: { ...client, ...changed } });

    await expect(service.preview(caller, '1001', input)).rejects.toMatchObject({ code });
    await expect(service.edit(caller, '1001', input)).rejects.toMatchObject({ code });
    expect(ports.writes).toEqual(['lock']);
  });
});
