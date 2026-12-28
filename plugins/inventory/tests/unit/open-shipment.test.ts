import { INVENTORY_ERROR_CODES as C } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { ShipmentOpenError } from '../../domain/errors';
import { StockWorld } from '../fakes/stock-world';

const beingSent = { codOrderId: '9', orderNumber: '#0009', isBeingSent: true };
const byHand = { codOrderId: '10', orderNumber: '#0010', isBeingSent: false };

describe('a variant of an order whose shipment nobody answered for yet', () => {
  let world: StockWorld;
  let variantId: string;
  beforeEach(() => {
    world = new StockWorld();
    variantId = world.variant('42');
  });

  it('cannot start to be counted, and nothing of the batch is written', async () => {
    world.openShipments.set(variantId, beingSent);

    const adding = world.add({ variantId: world.variant('41'), quantity: 1 }, { variantId, quantity: 1 });

    await expect(adding).rejects.toMatchObject({ code: C.ORDER_BEING_SENT });
    expect([world.items.size, world.movements]).toEqual([0, []]);
  });

  it('cannot stop being counted, but still takes stock and changes', async () => {
    await world.add({ variantId, quantity: 5 });
    world.openShipments.set(variantId, byHand);
    const { id } = world.itemOf(variantId);

    await expect(world.stop(id)).rejects.toMatchObject({ code: C.SHIPMENT_UNFINISHED });
    await world.add({ variantId, quantity: 1 });
    await world.adjust(id, { delta: -2, reason: 'correction' });

    expect(world.shelf.get(variantId)).toMatchObject({ onHand: 4, isCounted: true });
  });

  it('names the first order the member may see, with what holds that one up', () => {
    const refusal = new ShipmentOpenError([beingSent, byHand]);

    expect([refusal.code, refusal.named]).toEqual([C.ORDER_BEING_SENT, undefined]);
    expect(refusal.seenBy(new Set()).named).toBeUndefined();
    expect(refusal.seenBy(new Set(['10']))).toMatchObject({ code: C.SHIPMENT_UNFINISHED, named: byHand });
  });
});
