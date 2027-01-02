import { CATALOG_ERROR_CODES, INVENTORY_ERROR_CODES, type PermissionKey } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderProcessKit } from '../../../order-ops/tests/integration/order-process-kit';
import { LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(432);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const buyers = orderProcessKit(suite);

const { OPTION_HAS_STOCK, PRODUCT_HAS_STOCK, PRODUCT_NOT_FOUND } = CATALOG_ERROR_CODES;
const SIZES = { optionGroups: [{ name: 'Size', values: ['S', 'M'] }] };
const ONLY_S = { optionGroups: [{ name: 'Size', values: ['S'] }] };
const ONLY_M = { optionGroups: [{ name: 'Size', values: ['M'] }] };
const MAY_EDIT: readonly PermissionKey[] = [
  'catalog.products.view',
  'catalog.products.edit',
  'catalog.products.delete',
];

const saying = ({ status, body: { code, inTheWay } }: RestAnswer) => ({ status, code, inTheWay });
const answered = (settled: PromiseSettledResult<RestAnswer>[]) =>
  settled.map((each): unknown => (each.status === 'fulfilled' ? [each.value.status, each.value.body['code']] : each));

describe('an option that still has units', { timeout: TEST_TIMEOUT_MS }, () => {
  const { a, b } = kit;
  const withoutS = (productId: string) => dispatching.api().rest('PATCH', `/catalog/products/${productId}`, ONLY_M);
  const deleted = (productId: string) => dispatching.api().rest('DELETE', `/catalog/products/${productId}`);
  const counted = async (title: string, quantity = 40) => {
    const { productId, idOf } = await stock.productOf(title, SIZES);
    const variantId = idOf('S');
    const { id } = await stock.counted({ variantId, quantity, price: 900 });
    return { productId, variantId, itemId: id, mediumId: idOf('M') };
  };
  const isLive = async (variantId: string): Promise<boolean> =>
    (await kit.sql('SELECT 1 FROM product_variant WHERE id = $1 AND "deletedAt" IS NULL', [variantId])).length === 1;
  const inTheWay = (variantId: string, name: string, units: object[]) => [{ variantId, name, units }];

  it('is removed by no save and with no product: the refusal names it and its 40, and nothing is written', async () => {
    const { productId, variantId } = await counted('Shirt');
    const before = await stock.writtenIn(a());

    const answers = [await withoutS(productId), await deleted(productId)];

    const shirts = inTheWay(variantId, 'Shirt - S', [{ kind: 'on-shelf', count: 40 }]);
    expect(answers.map(saying)).toEqual([
      { status: 409, code: OPTION_HAS_STOCK, inTheWay: shirts },
      { status: 409, code: PRODUCT_HAS_STOCK, inTheWay: shirts },
    ]);
    expect(await isLive(variantId)).toBe(true);
    expect(await stock.writtenIn(a())).toEqual(before);
  });

  it('is removed once its 40 units are written off', async () => {
    const { productId, variantId, itemId } = await counted('Stolen');
    await stock.adjust(itemId, { delta: -40, reason: 'theft_or_loss' });

    const answer = await withoutS(productId);

    expect(answer.status, answer.text).toBe(200);
    expect(await isLive(variantId)).toBe(false);
  });

  it('has stock without a number for a member who may not see the stock', async () => {
    const { productId, variantId } = await counted('Not for your eyes');
    await dispatching.api().asMember(a(), [...MAY_EDIT]);

    const answers = [await withoutS(productId), await deleted(productId)];
    await stock.asOwnerOf(a());

    for (const answer of answers) {
      expect(saying(answer).inTheWay).toEqual(
        inTheWay(variantId, 'Not for your eyes - S', [{ kind: 'on-shelf', count: null }]),
      );
    }
  });

  it('is kept while an order holds it, while its parcel is on the road, and the parcel can be undispatched', async () => {
    const { productId, variantId, itemId } = await counted('On the road', 2);
    const order = await kit.ordered(variantId);
    const whileHeld = await deleted(productId);
    const parcelId = await kit.handed(order);
    await kit.consume(order);
    const whileAway = [await withoutS(productId), await deleted(productId)];

    await kit.undispatched(order, parcelId);

    const held = { kind: 'held', count: 2 };
    expect(saying(whileHeld).inTheWay).toEqual(
      inTheWay(variantId, 'On the road - S', [{ kind: 'on-shelf', count: 2 }, held]),
    );
    for (const answer of whileAway) {
      expect(saying(answer).inTheWay).toEqual(
        inTheWay(variantId, 'On the road - S', [{ kind: 'with-carrier', count: 2 }]),
      );
    }
    expect((await kit.levelOf(variantId)).onHand).toBe(2);
    expect((await stock.adjust(itemId, { delta: 1, reason: 'correction' })).status).toBe(200);
  });

  it('leaves the new options of a counted product counted from 0, and those of any other product uncounted', async () => {
    const larger = (productId: string) =>
      dispatching.api().rest('PATCH', `/catalog/products/${productId}`, {
        optionGroups: [{ name: 'Size', values: ['S', 'M', 'L'] }],
      });
    const optionsOf = (productId: string) =>
      kit.sql<{ tracking: string; units: number }>(
        `SELECT variant."trackInventory" AS tracking, COALESCE(level."stockOnHand", 0) AS units
         FROM product_variant variant LEFT JOIN stock_level level ON level."productVariantId" = variant.id
         WHERE variant."productId" = $1 AND variant."deletedAt" IS NULL ORDER BY units DESC, tracking DESC`,
        [productId],
      );
    const { productId: whole, mediumId } = await counted('All counted');
    const { productId: partly } = await counted('One counted');
    await stock.counted({ variantId: mediumId, quantity: 3, price: 900 });

    const answers = [await larger(whole), await larger(partly)];

    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect((await optionsOf(whole)).map(({ tracking, units }) => [tracking, units])).toEqual([
      ['TRUE', 40],
      ['TRUE', 3],
      ['TRUE', 0],
    ]);
    expect((await optionsOf(partly)).map(({ tracking }) => tracking)).toEqual(['TRUE', 'FALSE', 'FALSE']);
  });

  it('leaves a new option counted from 0 when every option of a counted product is hidden', async () => {
    const { productId, variantId } = await stock.productOf('All hidden', ONLY_S);
    await stock.counted({ variantId, quantity: 40, price: 900 });
    const save = (body: object) => dispatching.api().rest('PATCH', `/catalog/products/${productId}`, body);
    const hidden = await save({ variants: [{ id: variantId, isHidden: true }] });

    const answer = await save(SIZES);

    expect([hidden.status, answer.status]).toEqual([200, 200]);
    expect(
      await kit.sql(
        `SELECT variant."trackInventory" AS tracking, level."stockOnHand" AS units
         FROM product_variant variant JOIN stock_level level ON level."productVariantId" = variant.id
         WHERE variant."productId" = $1 AND variant."deletedAt" IS NULL ORDER BY variant.id`,
        [productId],
      ),
    ).toEqual([
      { tracking: 'TRUE', units: 40 },
      { tracking: 'TRUE', units: 0 },
    ]);
  });

  it('is unknown to another business and another store, whose answer tells nothing of its stock', async () => {
    const { productId, variantId } = await counted('Foreign');

    await stock.asOwnerOf(b());
    const ofOthers = [await withoutS(productId), await deleted(productId)];
    await stock.asOwnerOf(a(), a().stores[1]);
    const ofSecondStore = [await withoutS(productId), await deleted(productId)];
    await stock.asOwnerOf(a());

    expect([...ofOthers, ...ofSecondStore].map(saying)).toEqual(
      Array.from({ length: 4 }, () => ({ status: 404, code: PRODUCT_NOT_FOUND, inTheWay: undefined })),
    );
    expect(await isLive(variantId)).toBe(true);
  });

  it('leaves no added unit behind when it is removed in the same moment, whichever comes first', async () => {
    const [removedFirst, addedFirst] = [await counted('Removed first', 0), await counted('Added first', 0)];
    const adding = (itemId: string) => () => stock.add(itemId, { quantity: 5 });
    const removing = (productId: string) => () => withoutS(productId);

    const removal = await kit.whileHeld(LOCK_LEVEL_SQL, removedFirst.variantId, [
      removing(removedFirst.productId),
      adding(removedFirst.itemId),
    ]);
    const addition = await kit.whileHeld(LOCK_LEVEL_SQL, addedFirst.variantId, [
      adding(addedFirst.itemId),
      removing(addedFirst.productId),
    ]);

    expect(answered(removal)).toEqual([
      [200, undefined],
      [409, INVENTORY_ERROR_CODES.OPTION_REMOVED],
    ]);
    expect(answered(addition)).toEqual([
      [200, undefined],
      [409, OPTION_HAS_STOCK],
    ]);
    expect((await kit.levelOf(removedFirst.variantId)).onHand).toBe(0);
  });

  it('is refused to an order that waited while it was removed, and is kept for an order that came first', async () => {
    const [removedFirst, orderedFirst] = [await counted('Gone first', 0), await counted('Ordered first', 0)];
    const removing = (productId: string) => () => withoutS(productId);
    const ordering = (variantId: string) => () => buyers.place(kit.storeOf(a()), variantId, 2);

    const [, late] = await kit.whileHeld<unknown>(LOCK_LEVEL_SQL, removedFirst.variantId, [
      removing(removedFirst.productId),
      ordering(removedFirst.variantId),
    ]);
    await kit.whileHeld<unknown>(LOCK_LEVEL_SQL, orderedFirst.variantId, [
      ordering(orderedFirst.variantId),
      removing(orderedFirst.productId),
    ]);

    expect(late).toMatchObject({ status: 'rejected', reason: { message: expect.stringContaining('409') as string } });
    expect(await isLive(removedFirst.variantId)).toBe(false);
    expect(await kit.levelOf(removedFirst.variantId)).toEqual({ onHand: 0, allocated: 0 });
    expect(await isLive(orderedFirst.variantId)).toBe(true);
    expect(await kit.levelOf(orderedFirst.variantId)).toEqual({ onHand: 0, allocated: 2 });
  });
});
