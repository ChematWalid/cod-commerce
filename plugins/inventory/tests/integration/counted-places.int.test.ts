import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(912);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const stock = stockApiKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const bookOf = () => suite.app.get(LocationBook);
const places = dispatchPlacesKit({ dispatching, kit: goods, stock, inTransaction, bookOf });
const { depotWith, placesOf, defaultId, sent, expectPlacesToAddUp } = places;

interface Goods {
  readonly variantId: string;
  readonly itemId: string;
  readonly main: string;
  readonly depot: string;
  readonly shop: string;
  readonly order: ConfirmedOrder;
}

describe('a count of one location', { timeout: TEST_TIMEOUT_MS }, () => {
  const ordered = async (title: string): Promise<Goods> => {
    await stock.asOwnerOf(kit.a());
    const { variantId, itemId } = await kit.counted(title);
    const [main, depot] = [await defaultId(), await depotWith(variantId, 3)];
    const shop = await stock.located({ name: `Shop ${variantId}` });
    return { variantId, itemId, main, depot, shop, order: await kit.ordered(variantId) };
  };
  const delivered = async (title: string): Promise<Goods> => {
    const made = await ordered(title);
    const parcelId = await sent(made.order, made.depot);
    await kit.consume(made.order);
    await kit.hear(parcelId, 'delivered');
    return made;
  };
  const cancelledTooEarly = async (title: string): Promise<Goods & { readonly parcelId: string }> => {
    const made = await ordered(title);
    await places.accountOf();
    const { parcelId } = await kit.takenOver(kit.cancelOrder, made.order, { locationId: made.depot });
    await kit.consume(made.order);
    await stock.asOwnerOf(kit.a());
    expect(await placesOf(made.variantId)).toEqual({ [made.main]: 2, [made.depot]: 3 });
    return { ...made, parcelId };
  };
  const count = async ({ itemId }: Goods, locationId: string): Promise<void> => {
    await stock.asOwnerOf(kit.a());
    const answer = await stock.adjust(itemId, { delta: 0, reason: 'stock_count', locationId });
    expect(answer.status, answer.text).toBe(200);
  };
  const expectBooks = async ({ variantId }: Goods): Promise<void> => {
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  };
  const lostPlacesOf = ({ codOrderId }: ConfirmedOrder) =>
    kit.sql('SELECT "locationId"::text AS "locationId", units FROM goods_lost_place WHERE "codOrderId" = $1', [
      codOrderId,
    ]);

  it.each([
    ['another', 'depot', 0],
    ['the same', 'shop', 2],
  ] as const)('decides about a return that is undone only at %s location', async (_which, counted, stays) => {
    const made = await delivered(`Undone after a count of the ${counted}`);
    const { variantId, main, depot, shop, order } = made;
    const returnId = await kit.cameBack(order, 2, { arrived: 2, locationId: shop });
    await count(made, made[counted]);

    await kit.undoReturn(order, returnId);

    expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: 1, ...(stays === 0 ? {} : { [shop]: stays }) });
    await expectBooks(made);
  });

  it.each([
    ['not restocked again after a count of another', 'shop', 3],
    ['restocked after a count of the same', 'depot', 5],
  ] as const)('leaves units a cancellation had put back %s location', async (name, counted, atDepot) => {
    const made = await cancelledTooEarly(`Put back, ${name}`);
    const { variantId, main, depot, order, parcelId } = made;
    await kit.hear(parcelId, 'returned');
    await count(made, made[counted]);

    await kit.cameBack(order, 2, { arrived: 2 });

    expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: atDepot });
    await expectBooks(made);
  });

  it.each([
    ['another', 'shop', 1],
    ['the same', 'depot', 3],
  ] as const)('before a loss, of %s location, decides whether its units leave', async (_which, counted, atDepot) => {
    const made = await cancelledTooEarly(`Lost after a count of the ${counted}`);
    const { variantId, main, depot, order, parcelId } = made;
    await count(made, made[counted]);

    await kit.markLost(parcelId);
    await kit.consume(order);

    expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: atDepot });
    await expectBooks(made);
  });

  it.each([
    ['another', 'shop', 3],
    ['the same', 'depot', 1],
  ] as const)('after a loss, of %s location, decides whether they come back', async (_which, counted, atDepot) => {
    const made = await cancelledTooEarly(`Found after a count of the ${counted}`);
    const { variantId, main, depot, order, parcelId } = made;
    await kit.markLost(parcelId);
    await kit.consume(order);
    const whileLost = [await placesOf(variantId), await lostPlacesOf(order)];
    await count(made, made[counted]);

    await kit.correctEnd(order, 'on_the_way');
    await kit.consume(order);

    expect(whileLost).toEqual([{ [main]: 2, [depot]: 1 }, [{ locationId: depot, units: 2 }]]);
    expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: atDepot });
    expect(await lostPlacesOf(order)).toEqual(counted === 'shop' ? [] : [{ locationId: depot, units: 2 }]);
    await expectBooks(made);
  });

  it('is not needed to move units already on the shelf to the location a return names, and back', async () => {
    const made = await cancelledTooEarly('Put back, then named elsewhere');
    const { variantId, main, depot, shop, order, parcelId } = made;
    await kit.hear(parcelId, 'returned');

    const returnId = await kit.cameBack(order, 2, { arrived: 2, locationId: shop });
    const atShop = await placesOf(variantId);
    await kit.undoReturn(order, returnId);

    expect(atShop).toEqual({ [main]: 2, [depot]: 1, [shop]: 2 });
    expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: 3 });
    await expectBooks(made);
  });

  it.each([
    ['taken from there', 'depot', 0],
    ['left there once that location was counted', 'shop', 1],
  ] as const)('leaves units mended at a location %s when their return is undone', async (name, counted, atShop) => {
    const made = await delivered(`Mended, ${name}`);
    const { variantId, itemId, main, depot, shop, order } = made;
    const returnId = await kit.cameBack(order, 2, { arrived: 2, damaged: 2 });
    await stock.asOwnerOf(kit.a());
    const mended = await stock.adjust(itemId, { delta: 1, reason: 'damaged', locationId: shop });
    expect(mended.status, mended.text).toBe(200);
    await count(made, made[counted]);

    await kit.undoReturn(order, returnId);

    expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: 1, ...(atShop === 0 ? {} : { [shop]: atShop }) });
    expect(await kit.damagedOf(variantId)).toBe(0);
    await expectBooks(made);
  });
});
