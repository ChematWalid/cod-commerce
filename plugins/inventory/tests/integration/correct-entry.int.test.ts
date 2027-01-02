import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { IdempotencyKeyReusedError, NotEnoughOnShelfError, StockEntryNotFoundError } from '../../domain/errors';
import { LocationClosedError } from '../../domain/locations/errors';
import type { StockEntryKey } from '../../domain/ports/stock-entries.port';
import { type Bought, correctEntryKit } from './correct-entry-kit';
import { dispatchPlacesKit, LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(933);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf: () => suite.app.get(LocationBook) });
const { placesOf, defaultId } = places;
const entries = correctEntryKit({ appOf: () => suite.app, kit, stock, inTransaction, defaultId });
const { bought, boughtAt, correct, done, adjust, sentFour, moved } = entries;
const { correctionsOf, onShelf, expectLastCorrection, expectRefusedWithoutAWrite } = entries;

type Since = (bought: Bought) => Promise<unknown>;

const UNITS_SINCE_COUNTING_STARTED_SQL = `
  SELECT COALESCE(sum(CASE direction WHEN 'in' THEN quantity WHEN 'out' THEN -quantity ELSE 0 END), 0)::int AS units
  FROM inventory_movement WHERE "variantId" = $1 AND bucket = 'shelf' AND ("recordedAt", id) >= (
    SELECT "recordedAt", id FROM inventory_movement WHERE "variantId" = $1 AND reason = 'stock_count'
    ORDER BY "recordedAt" DESC, id DESC LIMIT 1)`;

describe('a stock entry corrected to the units that really came', { timeout: TEST_TIMEOUT_MS }, () => {
  const { a, b, sql } = kit;

  it('takes the units that never came off the shelf and tells which entry, price and time it was', async () => {
    const goods = await bought('Typed 100 for 10');

    expect(await correct(goods, 10)).toEqual({ units: 10 });

    expect(await onShelf(goods)).toBe(10);
    await expectLastCorrection(goods, ['out', 90, -90]);
    await kit.expectBooksToAgree(goods.variantId);
    expect((await stock.activityOf(goods.variantId)).at(-1)).toMatchObject({ diff: { reason: 'entry_corrected' } });
  });

  it.each<[string, Since, { readonly shelf: number; readonly allocated?: number }]>([
    ['4 sold and sent', sentFour, { shelf: 6 }],
    ['4 held by an order', ({ variantId }) => kit.ordered(variantId, 4), { shelf: 10, allocated: 4 }],
    ['3 found damaged', (goods) => adjust(goods, -3, 'damaged'), { shelf: 7 }],
  ])('takes off the same units whatever happened to others since: %s', async (since, happen, left) => {
    const goods = await bought(`Since then: ${since}`);
    await happen(goods);

    await correct(goods, 10);

    expect(await kit.levelOf(goods.variantId)).toEqual({ onHand: left.shelf, allocated: left.allocated ?? 0 });
    await expectLastCorrection(goods, ['out', 90, -90]);
    await kit.expectBooksToAgree(goods.variantId);
  });

  it.each<[string, Since]>([
    ['a stock count', (goods) => adjust(goods, -90, 'stock_count')],
    ['an adjustment called a correction', (goods) => adjust(goods, -90, 'correction')],
  ])('leaves the shelf as %s made it, and corrects the purchase', async (name, count) => {
    const goods = await bought(`Counted by ${name}`);
    await count(goods);

    await correct(goods, 10);

    expect(await onShelf(goods)).toBe(10);
    await expectLastCorrection(goods, ['none', 0, -90]);
    await kit.expectBooksToAgree(goods.variantId);
  });

  it('leaves the shelf as it was counted when counting stopped and started again', async () => {
    const goods = await bought('Stopped and started again');
    await done(stock.stop(goods.itemId));
    await done(stock.batch([{ variantId: goods.variantId, quantity: 10 }]));

    await correct(goods, 10);

    await expectLastCorrection(goods, ['none', 0, -90]);
    expect(await onShelf(goods)).toBe(10);
    expect(await sql(UNITS_SINCE_COUNTING_STARTED_SQL, [goods.variantId])).toEqual([{ units: 10 }]);
  });

  it('moves nothing while counting is off, and corrects the purchase', async () => {
    const goods = await bought('No longer counted');
    await done(stock.stop(goods.itemId));
    const before = await kit.levelOf(goods.variantId);

    await correct(goods, 10);

    await expectLastCorrection(goods, ['none', 0, -90]);
    expect(await kit.levelOf(goods.variantId)).toEqual(before);
  });

  it('lets a count between two corrections win over the second', async () => {
    const goods = await bought('Sold, corrected, counted, corrected');
    await sentFour(goods);
    await correct(goods, 10);
    await adjust(goods, 0, 'stock_count');

    expect(await correct(goods, 12)).toEqual({ units: 12 });

    expect(await onShelf(goods)).toBe(6);
    await expectLastCorrection(goods, ['none', 0, 2]);
    await kit.expectBooksToAgree(goods.variantId);
  });

  it('adds units that came on top, and writes nothing when the same number is typed again', async () => {
    const goods = await bought('Typed 100 for 120');
    await correct(goods, 120);

    expect(await correct(goods, 120)).toEqual({ units: 120 });

    expect([await onShelf(goods), (await correctionsOf(goods)).length]).toEqual([120, 1]);
    await expectLastCorrection(goods, ['in', 20, 20]);
    await kit.expectBooksToAgree(goods.variantId);
  });

  describe('with two locations', () => {
    it('takes the units off the location they came to, when enough of them are still there', async () => {
      const goods = await bought('5 moved away');
      const [main, depot] = [await defaultId(), await stock.located()];
      await moved(goods, main, depot, 5);

      await correct(goods, 10);

      expect(await placesOf(goods.variantId)).toEqual({ [main]: 5, [depot]: 5 });
      await expectLastCorrection(goods, ['out', 90, -90]);
      await kit.expectBooksToAgree(goods.variantId);
    });

    it('refuses units that were moved away, and takes the same request once they are back', async () => {
      const goods = await bought('20 moved away');
      const [main, depot, key] = [await defaultId(), await stock.located(), randomUUID()];
      await moved(goods, main, depot, 20);

      await expectRefusedWithoutAWrite(() => correct(goods, 10, { key }), NotEnoughOnShelfError);
      await moved(goods, depot, main, 20);
      await correct(goods, 10, { key });

      expect(await placesOf(goods.variantId)).toEqual({ [main]: 10 });
      await kit.expectBooksToAgree(goods.variantId);
    });

    it('refuses units written off as lost, and a location that was closed', async () => {
      const lost = await bought('Written off');
      await adjust(lost, -90, 'theft_or_loss');
      const [main, depot] = [await defaultId(), await stock.located()];
      const closed = await boughtAt('At a closed location', depot);
      await moved(closed, depot, main, 100);
      await done(stock.closeLocation(depot));

      await expectRefusedWithoutAWrite(() => correct(lost, 10), NotEnoughOnShelfError);
      await expectRefusedWithoutAWrite(() => correct(closed, 10), LocationClosedError);
    });

    it('is decided by a count of its own location only, and names that location also for 0 units', async () => {
      const [main, depot] = [await defaultId(), await stock.located()];
      const goods = await boughtAt('Came to the depot', depot);
      await adjust(goods, 0, 'stock_count');

      await correct(goods, 10);
      await expectLastCorrection(goods, ['out', 90, -90], depot);
      await adjust(goods, 0, 'stock_count', { locationId: depot });
      await correct(goods, 12);

      await expectLastCorrection(goods, ['none', 0, 2], depot);
      expect(await placesOf(goods.variantId)).toEqual({ [main]: 5, [depot]: 10 });
      await kit.expectBooksToAgree(goods.variantId);
    });
  });

  it.each([
    [10, 12, [-90, 2]],
    [12, 10, [-88, -2]],
  ] as const)('to %d and to %d at once: one waits for the other and the last one stands', async (one, other, units) => {
    const goods = await bought(`At once: ${String(one)} first`);

    const answers = await kit.whileHeld(LOCK_LEVEL_SQL, goods.variantId, [
      () => correct(goods, one),
      () => correct(goods, other),
    ]);

    expect(answers).toMatchObject([{ value: { units: one } }, { value: { units: other } }]);
    expect((await correctionsOf(goods)).map(({ correctedUnits }) => correctedUnits)).toEqual(units);
    expect(await onShelf(goods)).toBe(other);
    await kit.expectBooksToAgree(goods.variantId);
  });

  it('is made once under one key, which another number cannot use', async () => {
    const goods = await bought('Sent twice');
    const key = randomUUID();

    expect([await correct(goods, 10, { key }), await correct(goods, 10, { key })]).toEqual([
      { units: 10 },
      { units: 10 },
    ]);

    expect(await correctionsOf(goods)).toHaveLength(1);
    await expectRefusedWithoutAWrite(() => correct(goods, 11, { key }), IdempotencyKeyReusedError);
  });

  it('is not found from another business or store, for another movement, or without the counts before it', async () => {
    const goods = await bought('Not theirs');
    await adjust(goods, -1, 'theft_or_loss');
    const [loss] = await sql<StockEntryKey>(
      `SELECT id::text AS id, "recordedAt" FROM inventory_movement WHERE "variantId" = $1 AND reason = 'theft_or_loss'`,
      [goods.variantId],
    );
    if (loss === undefined) throw new Error('no loss');
    const older = await bought('From before the counts were kept');
    await sql('UPDATE inventory_movement SET "shelfCounts" = NULL WHERE id = $1', [older.entry.id]);

    for (const asked of [
      () => correct(goods, 10, { business: b() }),
      () => correct(goods, 10, { store: a().stores[1] }),
      () => correct({ entry: loss }, 10),
      () => correct(older, 10),
    ]) {
      await expectRefusedWithoutAWrite(asked, StockEntryNotFoundError);
    }
  });

  it.each([
    [`reason = 'entry_corrected'`],
    ['"correctsMovementId" = 1, "correctedUnits" = 5'],
    [`reason = 'entry_corrected', "correctsMovementId" = 1`],
    [`reason = 'entry_corrected', "correctsMovementId" = 1, "correctedUnits" = 0`],
    [`reason = 'entry_corrected', "correctsMovementId" = 1, "correctedUnits" = 5`],
  ])('is refused by the database unless it names its entry and the units it moved: %s', async (change) => {
    const { variantId } = await bought('Half a correction');

    await expect(sql(`UPDATE inventory_movement SET ${change} WHERE "variantId" = $1`, [variantId])).rejects.toThrow(
      'CHK_inventory_movement_corrects',
    );
  });
});
