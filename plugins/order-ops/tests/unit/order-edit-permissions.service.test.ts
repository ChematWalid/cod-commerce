import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { anEditableOrder, anEditCaller, anEditInput, anItem, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { recordingSignals } from '../fakes/recording-order-signals';

const A = { businessId: toBusinessId('1') };

const codeOf = async (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => 'ok',
    (error: unknown) => (error as { code?: unknown }).code,
  );

describe('what the member may change (D6726)', () => {
  let ports: InMemoryEditPorts;
  let service: OrderEditService;
  const itemsOnly = anEditCaller({ detailStoreIds: [] });
  const detailsOnly = anEditCaller({ itemStoreIds: [] });
  const units = anEditInput(2, 5_100);
  const moved = { ...units.client, address: 'Rue 5' };
  const address = { ...anEditInput(1, 3_100), client: moved };
  const both = { ...units, client: moved };

  beforeEach(() => {
    const orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001', { orderId: '91001' }));
    ports = new InMemoryEditPorts();
    service = new OrderEditService({
      orders,
      projection: ports,
      linked: ports,
      editor: ports,
      repricer: ports,
      discounts: ports,
      timeline: ports,
      publisher: ports,
      ids: ports,
      administrator: { idOf: () => Promise.resolve(42) },
      signals: recordingSignals().signals,
    });
  });

  it.each([
    ['products without orders.items.edit', detailsOnly, units],
    ['the address without orders.edit', itemsOnly, address],
    [
      'a delivery price without orders.edit',
      anEditCaller({ detailStoreIds: [], discountStoreIds: ['1'] }),
      {
        ...anEditInput(1, 2_800),
        shippingPrice: 300,
        shippingPriceSource: 'manual' as const,
      },
    ],
    ['both with orders.edit alone', detailsOnly, both],
    ['both with orders.items.edit alone', itemsOnly, both],
    ['products with the key held on another store', anEditCaller({ itemStoreIds: ['2'] }), units],
  ])('refuses %s, in the preview too, before it prices or writes', async (_what, member, input) => {
    const codes = [
      await codeOf(service.preview(member, '1001', input)),
      await codeOf(service.edit(member, '1001', input)),
    ];

    expect(codes).toEqual([C.EDIT_PERMISSION_REQUIRED, C.EDIT_PERMISSION_REQUIRED]);
    expect(ports.requests).toEqual([]);
    expect(ports.writes).toEqual(['lock']);
  });

  describe('an order with an add-on', () => {
    const addon = anItem('8', 1, 1_000, { kind: 'addon', addonOfferId: '503', parentVariantId: '7' });
    const asLines = [
      { variantId: '7', quantity: 1 },
      { variantId: '8', quantity: 1 },
    ];
    const phone = { ...units.client, phone: '+213555998877' };

    beforeEach(() => {
      ports.order = anEditableOrder({ items: [anItem('7', 1, 2_500), addon], total: 4_100 });
    });

    it.each([
      ['alone', units.client],
      ['with a new phone', phone],
    ])('refuses it as a normal line to who may not change products, %s', async (_how, client) => {
      const input = { ...anEditInput(1, 4_100), lines: asLines, removeAddonOfferIds: ['503'], client };

      const codes = [
        await codeOf(service.preview(detailsOnly, '1001', input)),
        await codeOf(service.edit(detailsOnly, '1001', input)),
      ];

      expect(codes).toEqual([C.EDIT_PERMISSION_REQUIRED, C.EDIT_PERMISSION_REQUIRED]);
      expect(ports.requests).toEqual([]);
      expect(ports.writes).toEqual(['lock']);
    });

    it('refuses to drop it without lines to who may not change products', async () => {
      const input = { expectedTotal: 3_100, removeAddonOfferIds: ['503'] };

      expect(await codeOf(service.edit(detailsOnly, '1001', input))).toBe(C.EDIT_PERMISSION_REQUIRED);
    });

    it('prices the goods the order holds for a new phone sent without lines', async () => {
      const preview = await service.preview(detailsOnly, '1001', { client: phone, expectedTotal: 0 });

      const [request] = ports.requests;
      expect(preview.fields).toContain('phone');
      expect(request?.next.lines).toEqual([{ variantId: '7', quantity: 1 }]);
      expect(request?.next.addons).toEqual([{ offerId: '503', variantId: '8', quantity: 1 }]);
    });
  });

  it('lets each key change what it covers, a total that moves with the products included', async () => {
    const products = await service.edit(itemsOnly, '1001', units);
    const place = await service.edit(detailsOnly, '1001', address);

    expect([products.fields, place.fields]).toEqual([['items', 'total'], ['address']]);
  });
});
