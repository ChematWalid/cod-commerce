import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { anEditCaller, anEditInput, anItem, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { recordingSignals } from '../fakes/recording-order-signals';

const caller = anEditCaller();

describe('an edit of an order with a product no longer sold', () => {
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

  it('compares with no price of today, and still says what the edit changes', async () => {
    ports.hasPriceToday = false;

    const preview = await service.edit(caller, '1001', anEditInput(2, 5_100));

    expect(preview).toMatchObject({ before: null, drift: null, delta: 2_000, after: { total: 5_100 } });
    expect(ports.published).toMatchObject([{ totalBefore: 3_100, totalAfter: 5_100 }]);
  });

  it('prices it with what the stored order holds, and nothing a request says', async () => {
    const forged = { ...anEditInput(1, 0), held: { own: [], merged: [], addons: [] } };

    await service.preview(caller, '1001', { ...forged, lines: [{ variantId: '7', quantity: 2 }] });

    const line = { variantId: '7', productId: '77', quantity: 1, contents: null, agreedPrice: 2_500 };
    expect(ports.requests.map(({ held }) => held)).toEqual([{ own: [line], merged: [], addons: [] }]);
  });

  it('adds what the order merged into it holds', async () => {
    const merged = { items: [anItem('7', 2, 2_400)], recordedContents: [] };

    await service.preview(caller, '1001', anEditInput(3, 0), { merged });

    expect(ports.requests[0]?.held.merged).toMatchObject([{ variantId: '7', quantity: 2, agreedPrice: 2_400 }]);
  });

  it('refuses in the preview what the save refuses: a line of a deleted product that gains units', async () => {
    ports.hasPriceToday = false;
    ports.deletedVariantIds = ['7'];

    const refusal = { code: C.EDIT_VARIANT_UNAVAILABLE };
    await expect(service.preview(caller, '1001', anEditInput(2, 0))).rejects.toMatchObject(refusal);
    await expect(service.edit(caller, '1001', anEditInput(2, 5_100))).rejects.toMatchObject(refusal);
    expect(ports.writes).toEqual(['lock']);
  });
});
