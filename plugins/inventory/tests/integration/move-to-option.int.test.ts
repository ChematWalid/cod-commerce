import { INVENTORY_ERROR_CODES as C, type PermissionKey } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(434);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const reads = stockReadsKit(dispatching);

const SIZES = { optionGroups: [{ name: 'Size', values: ['S', 'M', 'L'] }] };
const MAY_ADJUST: readonly PermissionKey[] = ['inventory.stock.adjust', 'inventory.stock.view'];

describe('moving units to another option of the product', { timeout: TEST_TIMEOUT_MS }, () => {
  const { a, b } = kit;
  beforeEach(() => stock.asOwnerOf(a()));

  const shirtIn = async (title: string, ...quantities: readonly { quantity: number; price?: number }[]) => {
    const { productId } = await stock.productOf(title, SIZES);
    const variants = await kit.sql<{ id: string }>(
      'SELECT id::text FROM product_variant WHERE "productId" = $1 ORDER BY id',
      [productId],
    );
    const items = [];
    for (const [index, goods] of quantities.entries()) {
      items.push(await stock.counted({ variantId: variants[index]?.id ?? '', ...goods }));
    }
    return items;
  };
  const sizesOf = async (title: string, ...quantities: readonly { quantity: number; price?: number }[]) => {
    const [small, medium, large] = await shirtIn(
      title,
      ...quantities,
      ...Array.from({ length: 3 - quantities.length }, () => ({ quantity: 0 })),
    );
    if (small === undefined || medium === undefined || large === undefined) throw new Error('no three sizes');
    return { small, medium, large };
  };
  const goodsOf = async (title: string) =>
    (await reads.listed({ q: title }))
      .map(({ name, onHand, damaged, price }) => [name.replace(`${title} - `, ''), onHand, damaged, price])
      .sort();
  const refusalOf = ({ status, body: { code, prices } }: Awaited<ReturnType<typeof stock.moveToOption>>) => ({
    ...{ status, code, prices },
  });

  it('shares 40 at 900 as 10, 15 and 15 without a loss or a purchase, and the history names each other', async () => {
    const { small, medium, large } = await sizesOf('Shared', { quantity: 40, price: 900 });
    const before = (await reads.summary()).onShelf;
    for (const { variantId: toVariantId } of [medium, large]) {
      const answer = await stock.moveToOption(small.id, { toVariantId, quantity: 15 });
      expect(answer.status, answer.text).toBe(204);
    }

    expect(await goodsOf('Shared')).toEqual([
      ['L', 15, 0, 900],
      ['M', 15, 0, 900],
      ['S', 10, 0, 900],
    ]);
    expect((await reads.summary()).onShelf).toEqual(before);
    const moves = await kit.sql<{ pairs: number; moves: number; reasons: string }>(
      `SELECT count(DISTINCT "transferId")::int AS pairs, count(*)::int AS moves, string_agg(DISTINCT reason, ',') AS reasons
       FROM inventory_movement WHERE "variantId" = ANY($1::int[]) AND quantity > 0 AND reason <> 'received'`,
      [[small, medium, large].map(({ variantId }) => variantId)],
    );
    expect(moves).toEqual([{ pairs: 2, moves: 4, reasons: 'moved_to_option' }]);
    const { items } = await reads.history({ variantId: medium.variantId, limit: '1' });
    expect(items[0]).toMatchObject({
      ...{ reason: 'moved_to_option', direction: 'in', quantity: 15, otherOption: 'Shared - S' },
    });
    for (const { variantId } of [small, medium, large]) await kit.expectBooksToAgree(variantId);
  });

  it('keeps 38 and 2 damaged, and keeps 3 and 7 at their own locations', async () => {
    const { small, medium } = await sizesOf('Kept', { quantity: 33, price: 900 });
    const depot = await stock.located();
    await stock.add(small.id, { quantity: 7, locationId: depot });
    await stock.adjust(small.id, { delta: -2, reason: 'damaged' });
    const toVariantId = medium.variantId;

    const answers = [
      await stock.moveToOption(small.id, { toVariantId, quantity: 31, damaged: 2 }),
      await stock.moveToOption(small.id, { toVariantId, quantity: 7, locationId: depot }),
    ];

    expect(answers.map(({ status }) => status)).toEqual([204, 204]);
    expect(await goodsOf('Kept')).toEqual([
      ['L', 0, 0, null],
      ['M', 38, 2, 900],
      ['S', 0, 0, 900],
    ]);
    const [away] = await kit.sql<{ quantity: number }>(
      'SELECT quantity FROM inventory_elsewhere WHERE "variantId" = $1 AND "locationId" = $2',
      [toVariantId, depot],
    );
    expect(away?.quantity).toBe(7);
  });

  it('is refused between two buy prices, which only a member who may see them reads', async () => {
    const { small, medium } = await sizesOf('Two prices', { quantity: 40, price: 900 }, { quantity: 10, price: 1_000 });
    const before = await stock.writtenIn(a());
    const move = () => stock.moveToOption(small.id, { toVariantId: medium.variantId, quantity: 40 });

    const asOwner = await move();
    await dispatching.api().asMember(a(), [...MAY_ADJUST]);
    const asMember = await move();

    const refused = { status: 409, code: C.OPTION_PRICES_DIFFER };
    expect(refusalOf(asOwner)).toEqual({ ...refused, prices: { from: 900, to: 1_000 } });
    expect(refusalOf(asMember)).toEqual({ ...refused, prices: undefined });
    expect(await stock.writtenIn(a())).toEqual(before);
  });

  it('names no option of another business or store, and needs the key of adjustments', async () => {
    const { small, medium } = await sizesOf('Ours', { quantity: 5, price: 900 });
    const toOurs = { toVariantId: medium.variantId, quantity: 1 };
    await dispatching.api().asMember(a(), ['inventory.stock.view', 'inventory.stock.add']);
    const withoutTheKey = await stock.moveToOption(small.id, toOurs);
    const answers = [];
    for (const [business, store] of [
      [b(), b().stores[0]],
      [a(), a().stores[1]],
    ] as const) {
      await stock.asOwnerOf(business, store);
      const { small: own } = await sizesOf('Theirs', { quantity: 5, price: 900 });
      answers.push(await stock.moveToOption(small.id, toOurs), await stock.moveToOption(own.id, toOurs));
    }
    await stock.asOwnerOf(a());

    expect(withoutTheKey.status).toBe(403);
    expect(answers.map(refusalOf)).toEqual(
      answers.map(() => ({ status: 404, code: C.ITEM_NOT_FOUND, prices: undefined })),
    );
    expect((await goodsOf('Ours')).map(([, onHand]) => onHand)).toEqual([0, 0, 5]);
  });

  it('two moves the other way round at once both end, with every unit in one place', async () => {
    const { small, medium } = await sizesOf('Crossed', { quantity: 5, price: 900 }, { quantity: 5, price: 900 });

    const ended = await kit.whileHeld(LOCK_LEVEL_SQL, small.variantId, [
      () => stock.moveToOption(small.id, { toVariantId: medium.variantId, quantity: 5 }),
      () => stock.moveToOption(medium.id, { toVariantId: small.variantId, quantity: 3 }),
    ]);

    expect(ended).toMatchObject([
      { status: 'fulfilled', value: { status: 204 } },
      { status: 'fulfilled', value: { status: 204 } },
    ]);
    expect((await goodsOf('Crossed')).map(([name, onHand]) => [name, onHand])).toEqual([
      ['L', 0],
      ['M', 7],
      ['S', 3],
    ]);
  });
});
