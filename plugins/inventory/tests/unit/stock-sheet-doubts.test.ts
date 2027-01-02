import { describe, expect, it } from 'vitest';
import { openShipment } from '../fakes/open-shipments';
import { SheetWorld } from '../fakes/sheet-world';

const HEADER = 'variant_id,sku,quantity,low_quantity,price';

describe('a stock sheet beside a parcel nobody confirmed', () => {
  it('asks to count a product on the stock page while a parcel of it is unconfirmed, and still takes its price', async () => {
    const world = new SheetWorld();
    for (const id of ['41', '42']) world.variant(id);
    await world.add({ variantId: '41', quantity: 5, price: 900 });
    world.openShipments.push(openShipment({ variantId: '41', isInDoubt: true }));
    const sheet = [HEADER, '41,,3,,', '42,,4,,'];

    const counted = await world.review(sheet);
    const priced = await world.review([HEADER, '41,,5,,950']);
    const { appliedCount } = await world.confirm(sheet, counted);

    expect(counted.problems).toEqual([expect.objectContaining({ row: 2, problem: 'order-unconfirmed' })]);
    expect([appliedCount, world.shelf.get('41')?.onHand, world.shelf.get('42')?.onHand]).toEqual([1, 5, 4]);
    expect([priced.problems, priced.changes.length]).toEqual([[], 1]);
  });
});
