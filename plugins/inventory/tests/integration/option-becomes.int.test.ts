import { CATALOG_ERROR_CODES as C, type ReturnableOrderView, RETURN_ROUTES } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { pathOf, type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(435);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const stock = stockApiKit(dispatching);
const reads = stockReadsKit(dispatching);

const LOCK_VARIANT_SQL = 'SELECT 1 FROM product_variant WHERE id = $1 FOR UPDATE';
const sizes = (...values: string[]) => [{ name: 'Size', values }];
const refusalOf = ({ status, body: { code, newOptions } }: RestAnswer) => ({ status, code, newOptions });

describe('an old option that becomes a new one', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => stock.asOwnerOf(kit.a()));

  const saved = (productId: string, body: object) =>
    dispatching.api().rest('PATCH', `/catalog/products/${productId}`, body);
  const counted = async (title: string, quantity = 40, more: object = {}) => {
    const { productId, variantId } = await stock.productOf(title, more);
    await stock.counted({ variantId, quantity, price: 900 });
    return { productId, variantId };
  };
  const optionsOf = async (title: string) =>
    (await reads.listed({ q: title }))
      .map(({ variantId, name, onHand, price }) => ({ variantId, name, onHand, price }))
      .sort((one, other) => one.name.localeCompare(other.name));
  const namesOn = async ({ codOrderId }: ConfirmedOrder) => {
    const detail = await dispatching.api().rest('GET', `/orders/${codOrderId}/detail`);
    const returnable = await dispatching.api().rest('GET', pathOf(RETURN_ROUTES.returnable, codOrderId));
    expect([detail.status, returnable.status]).toEqual([200, 200]);
    return [
      (detail.body['items'] as { name: string }[])[0]?.name,
      (returnable.body as unknown as ReturnableOrderView).items[0]?.label,
    ];
  };

  it('keeps its id, its 40 at 900 and its history: nothing moves, and the other new options start at 0', async () => {
    const { productId, variantId } = await counted('Plain shirt');
    const [before, journal] = [(await reads.summary()).onShelf, await stock.journalOf(variantId)];
    const optionGroups = sizes('S', 'M', 'L');

    const refused = await saved(productId, { optionGroups });
    const answer = await saved(productId, { optionGroups, becomes: [{ variantId, optionValues: ['S'] }] });

    expect(refusalOf(refused)).toEqual({
      ...{ status: 409, code: C.OPTION_HAS_STOCK },
      newOptions: { combinations: [['S'], ['M'], ['L']], areCounted: true },
    });
    expect(answer.status, answer.text).toBe(200);
    expect(await optionsOf('Plain shirt')).toEqual([
      { variantId: expect.any(String) as string, name: 'Plain shirt - L', onHand: 0, price: null },
      { variantId: expect.any(String) as string, name: 'Plain shirt - M', onHand: 0, price: null },
      { variantId, name: 'Plain shirt - S', onHand: 40, price: 900 },
    ]);
    expect((await reads.summary()).onShelf).toEqual(before);
    expect(await stock.journalOf(variantId)).toEqual(journal);
  });

  it('takes back its parcel of 2, which keeps the name the buyer ordered on the order and the return', async () => {
    const { productId, variantId } = await counted('Red cap', 5);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    const sentAs = fakes.finds.creates.at(-1)?.items[0]?.label;

    const becomes = [{ variantId, optionValues: ['S'] }];
    const answer = await saved(productId, { optionGroups: sizes('S'), becomes });
    const ofBefore = await namesOn(order);
    await kit.hear(parcelId, 'delivered');
    await kit.cameBack(order, 2, { arrived: 2 });
    const later = await kit.ordered(variantId, 1);

    expect(answer.status, answer.text).toBe(200);
    expect([sentAs, ...ofBefore]).toEqual(['Red cap', 'Red cap', 'Red cap']);
    expect((await namesOn(later))[0]).toBe('Red cap - S');
    expect((await kit.levelOf(variantId)).onHand).toBe(5);
    expect((await optionsOf('Red cap')).map(({ name }) => name)).toEqual(['Red cap - S']);
    await kit.expectBooksToAgree(variantId);
  });

  it.each(['order first', 'save first'] as const)(
    'keeps its stock and a new order of 2 placed at the same moment, %s',
    async (first) => {
      const title = `At once, ${first}`;
      const { productId, variantId } = await counted(title);
      const becomes = [{ variantId, optionValues: ['S'] }];
      const saving = () => saved(productId, { optionGroups: sizes('S', 'M'), becomes });
      const ordering = () => kit.ordered(variantId, 2);

      const ended = await kit.whileHeld<unknown>(
        LOCK_VARIANT_SQL,
        variantId,
        first === 'order first' ? [ordering, saving] : [saving, ordering],
      );

      expect(ended.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
      expect(await kit.levelOf(variantId)).toEqual({ onHand: 40, allocated: 2 });
      expect((await optionsOf(title)).map(({ name, onHand }) => [name, onHand])).toEqual([
        [`${title} - M`, 0],
        [`${title} - S`, 40],
      ]);
      await kit.expectBooksToAgree(variantId);
    },
  );

  it('is shown again at the price of its product when it was hidden and its product loses its options', async () => {
    const { productId, variantId } = await counted('Hidden size', 40, { optionGroups: sizes('S') });
    const variants = [{ id: variantId, isHidden: true, price: 3000 }];
    const hidden = await saved(productId, { variants });

    const answer = await saved(productId, { optionGroups: [], becomes: [{ variantId, optionValues: [] }], variants });

    expect(hidden.status, hidden.text).toBe(200);
    expect(answer.status, answer.text).toBe(200);
    expect((answer.body['product'] as { variants: object[] }).variants).toMatchObject([
      { id: variantId, isHidden: false, price: 2500, optionValues: [] },
    ]);
    expect(await optionsOf('Hidden size')).toEqual([{ variantId, name: 'Hidden size', onHand: 40, price: 900 }]);
  });

  it('is named again, with what it can become, when another old one is in the way', async () => {
    const { productId, idOf } = await stock.productOf('Two sizes', { optionGroups: sizes('S', 'M') });
    for (const size of ['S', 'M']) await stock.counted({ variantId: idOf(size), quantity: 3, price: 900 });
    const becomes = [{ variantId: idOf('S'), optionValues: ['40'] }];

    const answer = await saved(productId, { optionGroups: sizes('38', '40', '42'), becomes });

    expect(refusalOf(answer)).toEqual({
      ...{ status: 409, code: C.OPTION_HAS_STOCK },
      newOptions: { combinations: [['38'], ['40'], ['42']], areCounted: true },
    });
    const units = [{ kind: 'on-shelf', count: 3 }];
    expect(answer.body['inTheWay']).toHaveLength(2);
    expect(answer.body['inTheWay']).toEqual(
      expect.arrayContaining(['S', 'M'].map((size) => ({ variantId: idOf(size), name: `Two sizes - ${size}`, units }))),
    );
  });

  it('is one only: two old options never become the same new one, and nothing is written', async () => {
    const { productId } = await stock.productOf('Two reds', { optionGroups: sizes('S', 'M') });
    const old = await kit.sql<{ id: string }>(
      'SELECT id::text FROM product_variant WHERE "productId" = $1 ORDER BY id',
      [productId],
    );
    for (const { id: variantId } of old) await stock.counted({ variantId, quantity: 3, price: 900 });
    const before = await stock.writtenIn(kit.a());
    const becomes = old.map(({ id: variantId }) => ({ variantId, optionValues: ['One size'] }));

    const answer = await saved(productId, { optionGroups: sizes('One size'), becomes });

    expect(refusalOf(answer)).toEqual({ status: 409, code: C.OPTION_TAKEN, newOptions: undefined });
    expect(await stock.writtenIn(kit.a())).toEqual(before);
  });

  it('is an option of the product itself, never one of another business or store', async () => {
    const ours = await counted('Ours', 7);
    const answers: RestAnswer[] = [];
    for (const [business, store] of [
      [kit.b(), kit.b().stores[0]],
      [kit.a(), kit.a().stores[1]],
    ] as const) {
      await stock.asOwnerOf(business, store);
      const theirs = await counted('Theirs', 1);
      const becomes = [{ variantId: ours.variantId, optionValues: ['S'] }];
      answers.push(await saved(theirs.productId, { optionGroups: sizes('S'), becomes }));
      answers.push(await saved(ours.productId, { optionGroups: sizes('S'), becomes }));
    }
    await stock.asOwnerOf(kit.a());

    expect(answers.map(refusalOf)).toEqual(
      answers.map(() => ({ status: 404, code: C.PRODUCT_NOT_FOUND, newOptions: undefined })),
    );
    expect((await optionsOf('Ours')).map(({ name, onHand }) => [name, onHand])).toEqual([['Ours', 7]]);
  });
});
