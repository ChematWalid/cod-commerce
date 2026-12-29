import { ConfigService, Logger } from '@vendure/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { refusing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { acceptanceKit } from '../../../returns/tests/integration/acceptance-kit';
import { HOLD_CHECK_TASK_ID } from '../../domain/constants';
import { type HoldFigures, type HoldMismatch, holdMismatchesOf } from '../../domain/hold-check';
import { checkHolds } from '../../infrastructure/hold-check/hold-check';
import { holdFiguresQuery, HoldFiguresReader } from '../../infrastructure/hold-check/hold-figures.reader';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { parcelDoubtKit } from './parcel-doubt-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(893);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const books = orderStockKit(suite, dispatching, orders);
const kit = { ...books, ...returnStockKit(suite, dispatching, books) };
const stock = stockApiKit(dispatching);
const { twoPacksAndAShirt } = packStockKit(suite, orders, books);
const { inDoubt } = parcelDoubtKit(suite, dispatching, books);
const acceptance = acceptanceKit(dispatching);

const FINISHED = 5_000;
const reader = () => suite.app.get(HoldFiguresReader);
const storeOfA = () => ({ businessId: kit.a().businessId, storeId: kit.storeOf(kit.a()).id });
const heldOf = async (variantId: string): Promise<HoldFigures | undefined> =>
  (await reader().figuresOf(storeOfA())).find((figures) => figures.variantId === variantId);
const mismatches = async (): Promise<HoldMismatch[]> => {
  const found: HoldMismatch[] = [];
  for (const store of await reader().storesAfter('0', 100)) {
    found.push(...holdMismatchesOf(store, await reader().figuresOf(store)));
  }
  return found;
};

const sentAndDelivered = async (title: string, quantity: number) => {
  const { variantId } = await kit.counted(title);
  const goods = await kit.sentAndHeard(variantId, quantity);
  await kit.hear(goods.parcelId, 'delivered');
  return { variantId, ...goods };
};

const SITUATIONS: Readonly<Record<string, { readonly held: number; readonly variantOf: () => Promise<string> }>> = {
  'a confirmed order': {
    held: 2,
    variantOf: async () => {
      const { variantId } = await kit.counted('Confirmed');
      await kit.ordered(variantId);
      return variantId;
    },
  },
  'two packs and a single unit of the same product': {
    held: 3,
    variantOf: async () => (await twoPacksAndAShirt('Held')).shirt,
  },
  'a cancelled order': {
    held: 0,
    variantOf: async () => {
      const { variantId } = await kit.counted('Cancelled');
      await kit.cancelOrder(await kit.ordered(variantId));
      return variantId;
    },
  },
  'a parcel in doubt': { held: 0, variantOf: async () => (await inDoubt('In doubt')).variantId },
  'a parcel the carrier refused': {
    held: 2,
    variantOf: async () => {
      const { variantId } = await kit.counted('Refused');
      await kit.handed(await kit.ordered(variantId), refusing('carrierRejected'));
      return variantId;
    },
  },
  'a parcel taken back': {
    held: 2,
    variantOf: async () => {
      const { variantId } = await kit.counted('Taken back');
      const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
      await kit.undispatched(order, parcelId);
      return variantId;
    },
  },
  'a parcel returned and processed': {
    held: 0,
    variantOf: async () => {
      const { variantId } = await kit.counted('Returned');
      const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
      await kit.hear(parcelId, 'returned');
      await kit.cameBack(order, 2, { arrived: 2, damaged: 1 });
      return variantId;
    },
  },
  'a lost parcel': {
    held: 0,
    variantOf: async () => {
      const { variantId } = await kit.counted('Lost');
      const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
      await kit.markLost(parcelId);
      await kit.consume(order);
      return variantId;
    },
  },
  'a parcel of which the buyer kept a part': {
    held: 0,
    variantOf: async () => {
      const { variantId, order } = await sentAndDelivered('Partly accepted', 3);
      await stock.asOwnerOf(kit.a());
      const kept = await acceptance.keptOf(order.codOrderId, 2);
      await acceptance.accepted(order.codOrderId, { kept, cash: 3_000 });
      return variantId;
    },
  },
  'an exchange still to be sent': {
    held: 1,
    variantOf: async () => {
      const { order } = await sentAndDelivered('Exchanged', 2);
      const { variantId } = await kit.counted('Taken instead');
      await kit.plannedFor(order, await kit.ordered(variantId, 1), 1);
      return variantId;
    },
  },
  'a product counted while an order waited for it': {
    held: 2,
    variantOf: async () => {
      const variantId = await kit.aProduct('Counted later');
      await kit.ordered(variantId);
      await stock.counted({ variantId, quantity: 5 });
      return variantId;
    },
  },
  'an order that got only what the shelf still had': {
    held: 4,
    variantOf: async () => {
      const { variantId } = await kit.counted('Partly held');
      await kit.sellWhenOut(variantId, false);
      const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
      await kit.ordered(variantId, 3);
      await kit.sql('UPDATE stock_level SET "stockOnHand" = 2 WHERE "productVariantId" = $1', [variantId]);
      await kit.undispatched(order, parcelId);
      return variantId;
    },
  },
};

describe('holds that are as the open orders say', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each(Object.entries(SITUATIONS))('%s', async (_name, { held, variantOf }) => {
    const variantId = await variantOf();

    expect(await heldOf(variantId)).toEqual(held === 0 ? undefined : { variantId, allocated: held, owed: held });
    expect(await mismatches()).toEqual([]);
  });

  it('a product that is not counted, before its first count and after its last', async () => {
    const never = await kit.aProduct('Never counted');
    await kit.ordered(never);
    const { variantId, itemId } = await kit.counted('No longer counted');
    await kit.ordered(variantId);
    expect((await stock.stop(itemId)).status).toBeLessThan(300);

    expect([await heldOf(never), await heldOf(variantId)]).toEqual([undefined, undefined]);
    expect(await mismatches()).toEqual([]);
  });

  it('an order that is being sent while the check reads', async () => {
    const { variantId } = await kit.counted('Being sent');
    const order = await kit.ordered(variantId);
    const read = async () => ({ held: await heldOf(variantId), found: await mismatches() });
    const during: Awaited<ReturnType<typeof read>>[] = [];

    await kit.port.openPaused(kit.a(), order, async () => {
      during.push(await read());
    });

    expect(during).toEqual([{ held: { variantId, allocated: 2, owed: 2 }, found: [] }]);
    expect(await read()).toEqual({ held: undefined, found: [] });
  });

  it('reads the open orders only, by their index', async () => {
    const { variantId } = await kit.counted('Among many');
    const { codOrderId } = await kit.ordered(variantId);
    await kit.sql(`
      SET LOCAL session_replication_role = replica;
      INSERT INTO cod_order SELECT (jsonb_populate_record(o, jsonb_build_object('id', 900000000000 + n,
        'orderId', 1000000000 + n, 'orderNumber', NULL, 'quoteHash', NULL, 'status', 'Delivered'))).*
        FROM cod_order o, generate_series(1, ${String(FINISHED)}) n WHERE o.id = ${codOrderId};
      ANALYZE cod_order;`);

    const [statement, parameters] = holdFiguresQuery(storeOfA());
    const plan = await kit.sql<{ 'QUERY PLAN': string }>(`EXPLAIN ${statement}`, parameters);

    expect(plan.map((row) => row['QUERY PLAN']).join('\n')).not.toContain('Seq Scan on cod_order o');
  });
});

describe('a hold changed behind our back', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(kit.a()));
  afterEach(async () => {
    vi.restoreAllMocks();
    await stock.asOwnerOf(kit.a());
  });

  const WAITING_ORDER = `SELECT "codOrderId" FROM cod_order_item WHERE "variantId" = $1`;
  const foundOf = async (variantId: string) =>
    (await mismatches()).filter((mismatch) => mismatch.variantId === variantId);

  it.each([
    [
      'a unit held for nobody',
      'UPDATE stock_level SET "stockAllocated" = 3 WHERE "productVariantId" = $1',
      { allocated: 3, owed: 2 },
    ],
    [
      'a hold cut to 0',
      'UPDATE stock_level SET "stockAllocated" = 0 WHERE "productVariantId" = $1',
      { allocated: 0, owed: 2 },
    ],
    [
      'a hold kept by an order that is over',
      `UPDATE cod_order SET status = 'Cancelled' WHERE id IN (${WAITING_ORDER})`,
      { allocated: 2, owed: 0 },
    ],
    [
      'an order that holds more than it still has to send',
      'UPDATE order_line SET quantity = 1 WHERE "productVariantId" = $1',
      { allocated: 2, owed: 1 },
    ],
  ])('is found: %s', async (what, statement, figures) => {
    const { variantId } = await kit.counted(what);
    await kit.ordered(variantId);

    await kit.sql(statement, [variantId]);

    expect(await foundOf(variantId)).toEqual([{ ...storeOfA(), variantId, ...figures }]);
  });

  it('is not written back when the product is counted again', async () => {
    const { variantId, itemId } = await kit.counted('Counted again');
    const { codOrderId } = await kit.ordered(variantId, 2);
    await kit.ordered(variantId, 1);
    await kit.sql(`UPDATE cod_order SET status = 'Cancelled' WHERE id = $1`, [codOrderId]);
    const before = await foundOf(variantId);

    expect((await stock.stop(itemId)).status).toBeLessThan(300);
    await stock.counted({ variantId, quantity: 5 });

    expect(before).toMatchObject([{ allocated: 3, owed: 1 }]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 1 });
    expect(await foundOf(variantId)).toEqual([]);
  });

  it("is told with the ids of its own business, and leaves the other business's product alone", async () => {
    const own = (await kit.counted('Of business A')).variantId;
    await kit.ordered(own);
    await stock.asOwnerOf(kit.b());
    const theirs = (await kit.counted('Of business B')).variantId;
    await kit.ordered(theirs, 2, kit.b());
    await kit.sql('UPDATE stock_level SET "stockAllocated" = 7 WHERE "productVariantId" = $1', [theirs]);
    const levels = () => kit.sql('SELECT * FROM stock_level ORDER BY id');
    const before = await levels();
    const told = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);

    const { mismatched } = await checkHolds(reader());

    const lines = told.mock.calls.map(([line]) => JSON.parse(line) as HoldMismatch);
    const storeOfB = { businessId: kit.b().businessId, storeId: kit.storeOf(kit.b()).id };
    expect(lines.filter(({ businessId }) => businessId === storeOfB.businessId)).toEqual([
      { event: 'inventory.hold_mismatch', ...storeOfB, variantId: theirs, allocated: 7, owed: 2 },
    ]);
    expect(lines.map(({ variantId }) => variantId)).not.toContain(own);
    expect(mismatched).toBe(lines.length);
    expect(await levels()).toEqual(before);
  });
});

it('the hold check runs every night', () => {
  expect(suite.app.get(ConfigService).schedulerOptions.tasks.map(({ id }) => id)).toContain(HOLD_CHECK_TASK_ID);
});
