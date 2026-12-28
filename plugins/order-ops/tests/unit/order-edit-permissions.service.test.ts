import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { anEditCaller, anEditInput, InMemoryEditPorts } from '../fakes/edit-fakes';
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

  it('lets each key change what it covers, a total that moves with the products included', async () => {
    const products = await service.edit(itemsOnly, '1001', units);
    const place = await service.edit(detailsOnly, '1001', address);

    expect([products.fields, place.fields]).toEqual([['items', 'total'], ['address']]);
  });
});
