import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { anEditCaller, anEditInput, InMemoryEditPorts } from '../fakes/edit-fakes';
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
});
