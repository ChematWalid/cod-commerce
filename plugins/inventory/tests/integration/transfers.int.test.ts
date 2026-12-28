import { randomUUID } from 'node:crypto';
import { LOCATION_ROUTES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit, LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(907);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf: () => suite.app.get(LocationBook) });
const { depotWith, placesOf, defaultId, asked, expectPlacesToAddUp } = places;

const LOCK_LOCATION_SQL = 'SELECT 1 FROM inventory_location WHERE id = $1 FOR UPDATE';

interface TransferRow {
  readonly direction: string;
  readonly quantity: number;
  readonly locationId: string;
  readonly transferId: string;
}

const saying = ({ status, body: { code } }: RestAnswer) => [status, code];
const answersOf = (settled: PromiseSettledResult<unknown>[]) =>
  settled.map((each): unknown => (each.status === 'fulfilled' ? each.value : each.reason));

describe('stock moved between locations', { timeout: TEST_TIMEOUT_MS }, () => {
  const { a, b } = kit;
  const moving = (variantId: string, fromLocationId: string, toLocationId: string, quantity: number) => ({
    ...{ variantId, fromLocationId, toLocationId, quantity },
  });
  const transfersOf = (variantId: string) =>
    kit.sql<TransferRow>(
      `SELECT direction, quantity, "locationId"::text AS "locationId", "transferId"::text AS "transferId"
         FROM inventory_movement WHERE "variantId" = $1 AND reason = 'transfer' ORDER BY "recordedAt", id`,
      [variantId],
    );
  const elsewhereOf = (variantId: string) =>
    kit.sql('SELECT "locationId" FROM inventory_elsewhere WHERE "variantId" = $1', [variantId]);
  const expectBooks = async (variantId: string): Promise<void> => {
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  };

  describe('by a transfer', () => {
    it('leaves the total and what can be sold as they were, and records two sides of one transfer', async () => {
      const { variantId } = await kit.counted('Moved');
      const [main, depot] = [await defaultId(), await stock.located()];
      await kit.ordered(variantId, 1);
      const before = await kit.levelOf(variantId);

      const answer = await stock.transfer(moving(variantId, main, depot, 3));

      expect(answer.status, answer.text).toBe(204);
      expect(await kit.levelOf(variantId)).toEqual(before);
      expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: 3 });
      const rows = await transfersOf(variantId);
      expect(rows).toMatchObject([
        { direction: 'out', quantity: 3, locationId: main },
        { direction: 'in', quantity: 3, locationId: depot },
      ]);
      expect(new Set(rows.map(({ transferId }) => transferId)).size).toBe(1);
      expect(await stock.eventsOf(variantId)).toEqual(['received', 'transfer', 'transfer']);
      expect((await stock.activityOf(variantId)).at(-1)).toMatchObject({ action: 'inventory.stock.transferred' });
      await expectBooks(variantId);
    });

    it('is refused more units than the location holds, the one that holds the rest included', async () => {
      const { variantId } = await kit.counted('Not that many');
      const [main, depot] = [await defaultId(), await depotWith(variantId, 2)];
      const before = await stock.writtenIn(a());

      const answers = [
        await stock.transfer(moving(variantId, depot, main, 3)),
        await stock.transfer(moving(variantId, main, depot, 4)),
      ];

      expect(answers.map(saying)).toEqual([
        [409, 'inventory.not-enough-on-shelf'],
        [409, 'inventory.not-enough-on-shelf'],
      ]);
      expect(await stock.writtenIn(a())).toEqual(before);
    });

    it('takes nothing out of a short location that holds the rest, and fills it from another', async () => {
      const { variantId, itemId } = await kit.counted('Short rest');
      const [main, depot] = [await defaultId(), await depotWith(variantId, 4)];
      const taken = await stock.adjust(itemId, { delta: -3, reason: 'theft_or_loss' });
      expect(taken.status, taken.text).toBe(200);

      const out = await stock.transfer(moving(variantId, main, depot, 1));
      const into = await stock.transfer(moving(variantId, depot, main, 3));

      expect([saying(out), into.status]).toEqual([[409, 'inventory.not-enough-on-shelf'], 204]);
      expect(await placesOf(variantId)).toEqual({ [main]: 1, [depot]: 1 });
      await expectBooks(variantId);
    });

    it('is made once under one key, refused another body under it, and refused without one', async () => {
      const { variantId } = await kit.counted('Sent twice');
      const [main, depot, key] = [await defaultId(), await stock.located(), randomUUID()];
      const body = moving(variantId, main, depot, 2);

      const answers = [
        await stock.transfer(body, key),
        await stock.transfer(body, key),
        await stock.transfer({ ...body, quantity: 1 }, key),
        await dispatching.api().rest('POST', LOCATION_ROUTES.transfer, body),
      ];

      expect(answers.map(saying)).toEqual([
        [204, undefined],
        [204, undefined],
        [422, 'inventory.idempotency-key-reused'],
        [400, 'inventory.idempotency-key-required'],
      ]);
      expect(await transfersOf(variantId)).toHaveLength(2);
      expect(await placesOf(variantId)).toEqual({ [main]: 3, [depot]: 2 });
    });

    it('cannot overdraw a location when two come at once', async () => {
      const { variantId } = await kit.counted('Two at once');
      const [main, depot] = [await defaultId(), await depotWith(variantId, 3)];
      const request = () => stock.transfer(moving(variantId, depot, main, 2));

      const answers = answersOf(await kit.whileHeld(LOCK_LEVEL_SQL, variantId, [request, request]));

      expect(answers).toMatchObject([
        { status: 204 },
        { status: 409, body: { code: 'inventory.not-enough-on-shelf' } },
      ]);
      expect(await placesOf(variantId)).toEqual({ [main]: 4, [depot]: 1 });
      await expectBooks(variantId);
    });

    it('is refused for a variant nobody counts and for a pack', async () => {
      const [main, depot] = [await defaultId(), await stock.located()];
      const uncounted = await kit.aProduct('Never counted');
      const { variantId: pack } = await stock.productOf('A pack', { type: 'pack', price: undefined });

      const answers = [uncounted, pack].map((variantId) => stock.transfer(moving(variantId, main, depot, 1)));

      for (const answer of await Promise.all(answers)) {
        expect(saying(answer)).toEqual([404, 'inventory.item-not-found']);
      }
    });
  });

  describe('taking turns', () => {
    it.each(['the transfer', 'the sale'] as const)('with a sale of the same units, %s first', async (first) => {
      const { variantId } = await kit.counted(`Sale and transfer: ${first} first`);
      await kit.sellWhenOut(variantId, false);
      const [main, depot] = [await defaultId(), await depotWith(variantId, 3)];
      const order = await kit.ordered(variantId);
      const { parcelId } = await asked(order, depot);
      const transfer = () => stock.transfer(moving(variantId, depot, main, 2));
      const sale = () => dispatching.run(parcelId);
      const turns: (() => Promise<unknown>)[] = first === 'the transfer' ? [transfer, sale] : [sale, transfer];

      const answers = answersOf(await kit.whileHeld(LOCK_LEVEL_SQL, variantId, turns));
      await kit.consume(order);

      const isMoved = first === 'the transfer';
      expect(answers[isMoved ? 0 : 1]).toMatchObject({ status: isMoved ? 204 : 409 });
      expect(await dispatching.rowOf(parcelId)).toMatchObject(
        isMoved ? { state: 'failed', reason: 'locationShort' } : { state: 'dispatched' },
      );
      expect(await placesOf(variantId)).toEqual({ [main]: isMoved ? 4 : 2, [depot]: 1 });
      await expectBooks(variantId);
    });

    it.each(['the transfer', 'the stop'] as const)('with a stopped count, %s first', async (first) => {
      const { variantId, itemId } = await kit.counted(`Stop and transfer: ${first} first`);
      const [main, depot] = [await defaultId(), await stock.located()];
      const transfer = () => stock.transfer(moving(variantId, main, depot, 2));
      const stop = () => stock.stop(itemId);
      const isMoved = first === 'the transfer';

      const answers = answersOf(
        await kit.whileHeld(LOCK_LEVEL_SQL, variantId, isMoved ? [transfer, stop] : [stop, transfer]),
      );

      expect(answers).toMatchObject(
        isMoved
          ? [{ status: 204 }, { status: 204 }]
          : [{ status: 204 }, { status: 404, body: { code: 'inventory.item-not-found' } }],
      );
      expect(await elsewhereOf(variantId)).toEqual([]);
      expect(await transfersOf(variantId)).toHaveLength(isMoved ? 2 : 0);
    });

    it.each(['the transfer', 'the close'] as const)('with a close of its location, %s first', async (first) => {
      const { variantId } = await kit.counted(`Close and transfer: ${first} first`);
      const [main, depot] = [await defaultId(), await stock.located()];
      const transfer = () => stock.transfer(moving(variantId, main, depot, 2));
      const close = () => stock.closeLocation(depot);
      const isMoved = first === 'the transfer';

      const answers = answersOf(
        await kit.whileHeld(LOCK_LOCATION_SQL, depot, isMoved ? [transfer, close] : [close, transfer]),
      );

      expect(answers).toMatchObject([
        { status: 204 },
        { status: 409, body: { code: isMoved ? 'inventory.location-holds-stock' : 'inventory.location-closed' } },
      ]);
      expect(await placesOf(variantId)).toEqual(isMoved ? { [main]: 3, [depot]: 2 } : { [main]: 5 });
    });
  });

  describe('all into one location', () => {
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

  it('is refused by the database without the transfer it belongs to, or with one for another reason', async () => {
    const { variantId } = await kit.counted('Half a transfer');
    const changed = (change: string) =>
      kit.sql(`UPDATE inventory_movement SET ${change} WHERE "variantId" = $1`, [variantId]);

    await expect(changed(`reason = 'transfer'`)).rejects.toThrow('CHK_inventory_movement_transfer');
    await expect(changed(`"transferId" = 1`)).rejects.toThrow('CHK_inventory_movement_transfer');
  });
});
