import { describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(909);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf: () => suite.app.get(LocationBook) });
const { depotWith, placesOf, defaultId, expectPlacesToAddUp } = places;

const saying = ({ status, body: { code } }: RestAnswer) => [status, code];

describe('all stock brought into one location', { timeout: TEST_TIMEOUT_MS }, () => {
  const { a, b } = kit;
  const transfersOf = (variantId: string) =>
    kit.sql(`SELECT id FROM inventory_movement WHERE "variantId" = $1 AND reason = 'transfer'`, [variantId]);
  const elsewhereOf = (variantId: string) =>
    kit.sql('SELECT "locationId" FROM inventory_elsewhere WHERE "variantId" = $1', [variantId]);
  const consolidations = () =>
    kit.sql<{ summary: string }>(`SELECT summary FROM activity_log WHERE action = 'inventory.stock.consolidated'`);
  const expectBooks = async (variantId: string): Promise<void> => {
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  };

  it('empties every other one, which can then close', async () => {
    const [{ variantId: one }, { variantId: other }] = [await kit.counted('One'), await kit.counted('Other')];
    const [depot, shop] = [await depotWith(one, 2), await depotWith(other, 5)];
    const target = await stock.located();

    const answer = await stock.consolidate(target);

    expect([answer.status, answer.body]).toEqual([200, { left: 0 }]);
    expect((await placesOf(one))[target]).toBe(5);
    expect((await placesOf(other))[target]).toBe(5);
    expect([(await stock.closeLocation(depot)).status, (await stock.closeLocation(shop)).status]).toEqual([204, 204]);
    for (const variantId of [one, other]) await expectBooks(variantId);
    expect((await stock.consolidate(await defaultId())).body).toEqual({ left: 0 });
    for (const variantId of [one, other]) await expectBooks(variantId);
  });

  it('makes a full step of fifty moves, and the rest when asked again', async () => {
    const main = await defaultId();
    expect((await stock.consolidate(main)).body).toEqual({ left: 0 });
    const depots: string[] = [];
    while (depots.length < 9) depots.push(await stock.located());
    const variantIds: string[] = [];
    while (variantIds.length < 6) {
      const { variantId } = await stock.productOf(`Spread ${String(variantIds.length)}`);
      await stock.counted({ variantId, quantity: 20, price: 900 });
      for (const depot of depots) await places.move(variantId, depot, 1);
      variantIds.push(variantId);
    }
    const movedOf = async () => (await Promise.all(variantIds.map(transfersOf))).flat().length;

    const first = await stock.consolidate(main);
    const movedFirst = await movedOf();
    const second = await stock.consolidate(main);
    const told = await consolidations();
    const third = await stock.consolidate(main);

    expect([first.body, movedFirst]).toEqual([{ left: 1 }, 100]);
    expect([second.body, await movedOf()]).toEqual([{ left: 0 }, 108]);
    expect(told.at(-1)?.summary).toMatch(/^Stock brought together at one location: /);
    expect([third.body, await consolidations()]).toEqual([{ left: 0 }, told]);
    for (const variantId of variantIds) {
      expect(await placesOf(variantId)).toEqual({ [main]: 20 });
      await expectBooks(variantId);
    }
  });

  it('a location whose only units are of a deleted product can be emptied and closed', async () => {
    const { productId, variantId } = await stock.productOf('Deleted since');
    await stock.counted({ variantId, quantity: 5, price: 900 });
    const [main, depot] = [await defaultId(), await depotWith(variantId, 2)];
    const deleted = await dispatching.api().rest('DELETE', `/catalog/products/${productId}`);
    expect(deleted.body).toEqual({ success: true });
    expect(saying(await stock.closeLocation(depot))).toEqual([409, 'inventory.location-holds-stock']);

    const answer = await stock.consolidate(main);

    expect(answer.body).toEqual({ left: 0 });
    expect(await placesOf(variantId)).toEqual({ [main]: 5 });
    expect((await stock.closeLocation(depot)).status).toBe(204);
    await expectBooks(variantId);
  });

  it("touches no stock of the business's other store or of another business", async () => {
    await stock.asOwnerOf(b());
    const { variantId: theirs } = await stock.productOf('Theirs');
    await stock.counted({ variantId: theirs, quantity: 5 });
    await stock.asOwnerOf(a(), a().stores[1]);
    const { variantId: nextDoor } = await stock.productOf('Next door');
    await stock.counted({ variantId: nextDoor, quantity: 5 });
    await stock.asOwnerOf(a());
    const target = await stock.located();

    expect((await stock.consolidate(target)).body).toEqual({ left: 0 });

    for (const variantId of [theirs, nextDoor]) {
      expect([await elsewhereOf(variantId), await transfersOf(variantId)]).toEqual([[], []]);
    }
    expect((await stock.consolidate(await defaultId())).body).toEqual({ left: 0 });
  });
});
