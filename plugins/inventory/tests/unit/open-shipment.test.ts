import { INVENTORY_ERROR_CODES as C } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { StockWorld } from '../fakes/stock-world';

const NOTHING_KNOWN = { isBeingSent: false, isWaitingItsTurn: false, isInDoubt: false };
const beingSent = { ...NOTHING_KNOWN, codOrderId: '9', orderNumber: '#0009', isBeingSent: true };
const byHand = { ...NOTHING_KNOWN, codOrderId: '10', orderNumber: '#0010' };
const inDoubt = { ...NOTHING_KNOWN, codOrderId: '11', orderNumber: '#0011', isInDoubt: true };
const waiting = { ...NOTHING_KNOWN, codOrderId: '12', orderNumber: '#0012', isWaitingItsTurn: true };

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

  it.each([
    ['a carrier may have its parcel', inDoubt, C.ORDER_IN_DOUBT],
    ['its parcel waits to be sent', waiting, C.ORDER_WAITING],
    ['a second parcel waits while the first is in doubt', { ...waiting, isInDoubt: true }, C.ORDER_WAITING],
  ])('is told apart when %s', async (_name, shipment, code) => {
    world.openShipments.set(variantId, shipment);

    await expect(world.add({ variantId, quantity: 1 })).rejects.toMatchObject({ code });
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

  it('names the first order the member may see, with what holds that one up, or none', async () => {
    const other = world.variant('43');
    world.openShipments.set(variantId, beingSent);
    world.openShipments.set(other, byHand);
    const adding = () => world.add({ variantId, quantity: 1 }, { variantId: other, quantity: 1 });

    await expect(adding()).rejects.toMatchObject({ code: C.ORDER_BEING_SENT, shipment: { orderNumber: null } });
    world.visibleOrderIds.add('10');
    await expect(adding()).rejects.toMatchObject({ code: C.SHIPMENT_UNFINISHED, shipment: { orderNumber: '#0010' } });
  });
});
