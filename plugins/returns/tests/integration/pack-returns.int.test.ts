import { RETURN_ERROR_CODES as C, type ReturnRow } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { type PackOfShirtAndCap, packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import type { ChosenUnits } from '../../domain/units';
import { consumerKit } from './consumer-kit';
import { exchangeKit, refusalOf } from './exchange-kit';
import { listKit } from './list-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(927);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching), ...listKit(suite, dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};
const processing = processKit(dispatching);
const goods = packGoodsKit(suite);

type OrderItems = Parameters<typeof goods.place>[1];

const named = (text: string): string => expect.stringContaining(text) as string;
const arrived = (variantId: string, totalQuantity: number, damageQuantity = 0) => ({
  products: [{ variantId, totalQuantity, damageQuantity }],
});

describe('returning single products of a pack (D6719, D6720)', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  beforeEach(() => kit.api().asOwner(a()));

  const confirmedWith = async (items: OrderItems): Promise<ConfirmedOrder> => {
    const codOrderId = await goods.place(store(), items);
    const orderId = String((await orders.rowOf(codOrderId))['orderId']);
    await orders.move(store(), orderId, 'Confirmed');
    return { codOrderId, orderId, storeId: store().id };
  };
  const deliveredWith = async (items: OrderItems) => {
    const order = await kit.arrived(await confirmedWith(items));
    await kit.api().asOwner(a());
    return order;
  };
  const unitsOf = async (codOrderId: string, quantity = 1): Promise<(ChosenUnits & { variantId: string })[]> =>
    (await goods.itemsOf(codOrderId)).flatMap(({ id: itemId, variantId, components }) =>
      components.length === 0
        ? [{ itemId, variantId, quantity }]
        : components.map((packed) => ({ itemId, componentId: packed.id, variantId: packed.variantId, quantity })),
    );
  const unitOf = async (codOrderId: string, variantId: string, quantity = 1): Promise<ChosenUnits> => {
    const unit = (await unitsOf(codOrderId, quantity)).find((found) => found.variantId === variantId);
    if (unit === undefined) throw new Error(`no unit of variant ${variantId}`);
    return { itemId: unit.itemId, componentId: unit.componentId, quantity };
  };
  const idOf = ({ itemId, componentId }: ChosenUnits): string => componentId ?? itemId;
  const linesToldOf = async (codOrderId: string) =>
    (await processing.processedEventsOf(codOrderId)).map(({ lines }) =>
      lines.map(({ variantId, restockQty, damagedQty, missingQty }) => [variantId, restockQty, damagedQty, missingQty]),
    );
  const twoPacks = async (name: string): Promise<PackOfShirtAndCap & { readonly codOrderId: string }> => {
    const pack = await goods.aShirtAndCap(store(), name);
    const { codOrderId } = await deliveredWith([packLine(pack.pack, [pack.red, pack.cap], 2)]);
    return { ...pack, codOrderId };
  };

  it('one product of a pack comes back alone, then the rest, and no unit twice', async () => {
    const { codOrderId, pack, red, cap } = await twoPacks('Alone');
    const [caps, reds] = [await unitOf(codOrderId, cap, 2), await unitOf(codOrderId, red, 2)];
    const before = await kit.viewOf(codOrderId);

    const wholePack = await kit.open(codOrderId, [{ itemId: caps.itemId, quantity: 1 }]);
    const first = await kit.opened(codOrderId, caps);
    const processed = await processing.processReturn(first, arrived(cap, 2, 1));
    const again = await kit.open(codOrderId, [{ ...caps, quantity: 1 }]);
    const between = await kit.leftOf(codOrderId);
    const second = await kit.opened(codOrderId, reds);
    await processing.processReturn(second, arrived(red, 2));

    const inPack = { itemId: caps.itemId, ordered: 2, left: 2, pack: { variantId: pack, label: named('Alone pack') } };
    expect(before).toMatchObject({
      status: 'ok',
      items: [
        { ...inPack, componentId: idOf(reds), variantId: red, label: named('Alone red') },
        { ...inPack, componentId: idOf(caps), variantId: cap, label: named('Alone cap') },
      ],
    });
    expect([codeOf(wholePack), codeOf(again)]).toEqual([
      [422, C.PACK_PRODUCT_REQUIRED],
      [422, C.UNITS_EXCEEDED],
    ]);
    expect([processed.status, processed.body['lines']]).toEqual([200, await processing.storedLinesOf(first)]);
    expect(between).toEqual({ status: 'ok', left: [2, 0] });
    expect((await kit.returnsOf(codOrderId)).map(({ state, units }) => [state, units])).toEqual([
      ['processed', { [idOf(caps)]: 2 }],
      ['processed', { [idOf(reds)]: 2 }],
    ]);
    expect(await linesToldOf(codOrderId)).toEqual([[[cap, 1, 1, 0]], [[red, 2, 0, 0]]]);
    expect(await kit.leftOf(codOrderId)).toEqual({ status: 'nothing-left', left: [0, 0] });
    await goods.expectLinesMatchUnits(codOrderId);
  });

  it('refuses a product of another line, of another order and of another business, and writes nothing', async () => {
    const { pack, red, blue, cap } = await goods.aShirtAndCap(store(), 'Refused');
    const { codOrderId } = await deliveredWith([packLine(pack, [red, cap]), packLine(pack, [blue, cap])]);
    const { codOrderId: otherId } = await deliveredWith([packLine(pack, [red, cap])]);
    const [foreignStore] = suite.fixtures.b.stores;
    const theirs = await goods.aShirtAndCap(foreignStore, 'Theirs');
    const foreignId = await goods.place(foreignStore, [packLine(theirs.pack, [theirs.red, theirs.cap])]);
    const [reds, blues] = [await unitOf(codOrderId, red), await unitOf(codOrderId, blue)];
    const [others, foreign] = [await unitOf(otherId, red), await unitOf(foreignId, theirs.red)];
    const strangers = [
      { ...reds, componentId: blues.componentId },
      others,
      foreign,
      { ...reds, componentId: foreign.componentId },
    ];

    const opened = [];
    const quoted = [];
    for (const stranger of strangers) {
      opened.push(codeOf(await kit.open(codOrderId, [stranger])));
      quoted.push(refusalOf(await kit.quote(codOrderId, await kit.draftOf(codOrderId, [stranger]))));
    }
    const theirOrder = [await kit.open(foreignId, [foreign]), await kit.returnable(foreignId)];

    const refused = strangers.map(() => [422, C.UNITS_EXCEEDED]);
    expect([opened, quoted]).toEqual([refused, refused]);
    expect(theirOrder.map(codeOf)).toEqual([
      [404, C.NOT_FOUND],
      [404, C.NOT_FOUND],
    ]);
    for (const id of [codOrderId, otherId, foreignId]) expect(await kit.returnsOf(id)).toEqual([]);
  });

  it('keeps the same shirt alone and in a pack apart, and tells one line when one of the two is missing', async () => {
    const { pack, red, cap } = await goods.aShirtAndCap(store(), 'Both');
    const { codOrderId } = await deliveredWith([packLine(pack, [red, cap]), { variantId: red, quantity: 1 }]);
    const reds = (await unitsOf(codOrderId)).filter(({ variantId }) => variantId === red);
    const chosen = reds.map(({ itemId, componentId, quantity }) => ({ itemId, componentId, quantity }));

    const returnId = await kit.opened(codOrderId, ...chosen);
    await processing.processReturn(returnId, arrived(red, 1));
    const row = (await kit.one(returnId)).body as unknown as ReturnRow;
    const { amounts } = await kit.quotedBody(codOrderId, [await unitOf(codOrderId, cap)]);

    expect(reds).toHaveLength(2);
    expect((await kit.returnsOf(codOrderId))[0]?.units).toEqual(
      Object.fromEntries(chosen.map((unit) => [idOf(unit), 1])),
    );
    expect(row.items).toEqual([
      {
        ...{ productId: expect.any(String) as string, variantId: red, label: named('Both red'), quantity: 2 },
        packs: [{ variantId: pack, label: named('Both pack'), quantity: 1 }],
      },
    ]);
    expect(await linesToldOf(codOrderId)).toEqual([[[red, 1, 0, 1]]]);
    expect((await kit.viewOf(codOrderId)).items.map(({ variantId, left }) => [variantId, left])).toEqual([
      [red, 0],
      [cap, 1],
      [red, 0],
    ]);
    expect(amounts.credit).toBe(800);
    await goods.expectLinesMatchUnits(codOrderId);
  });

  it('an undelivered parcel brings back every product, processed one way in bulk', async () => {
    const { pack, red, cap } = await goods.aShirtAndCap(store(), 'Undelivered');
    const order = await confirmedWith([packLine(pack, [red, cap], 2), { variantId: red, quantity: 1 }]);
    const { codOrderId } = order;
    await kit.hear(await kit.dispatched(order), 'returned');
    await kit.consume(codOrderId);
    const [opened] = await kit.returnsOf(codOrderId);

    const answer = await processing.processAll([opened?.id ?? ''], 'restock');

    const units = await unitsOf(codOrderId);
    expect(opened).toMatchObject({ kind: 'undelivered', state: 'open' });
    expect(opened?.units).toEqual(Object.fromEntries(units.map((unit, at) => [idOf(unit), at === 2 ? 1 : 2])));
    expect(answer.body['results']).toMatchObject([{ status: 'done' }]);
    expect(await linesToldOf(codOrderId)).toEqual([
      [
        [red, 3, 0, 0],
        [cap, 2, 0, 0],
      ],
    ]);
    await goods.expectLinesMatchUnits(codOrderId);
  });

  it('opens one return when two members ask for the same product of a pack', async () => {
    const { codOrderId, cap } = await twoPacks('Raced');
    const caps = await unitOf(codOrderId, cap, 2);

    const answers = await kit.whileHeld(
      codOrderId,
      () => [kit.open(codOrderId, [caps]), kit.open(codOrderId, [caps])],
      () => Promise.resolve(),
    );

    expect(answers.map(codeOf).sort()).toEqual([
      [201, undefined],
      [409, C.IN_PROGRESS],
    ]);
    expect((await kit.returnsOf(codOrderId)).map(({ units }) => units)).toEqual([{ [idOf(caps)]: 2 }]);
  });

  it('exchanges one product of a pack for a pack: the credit is its share, and the courier hears its name', async () => {
    const { pack, red, blue, cap } = await goods.aShirtAndCap(store(), 'Swapped');
    const { codOrderId } = await deliveredWith([packLine(pack, [red, cap])]);
    const reds = await unitOf(codOrderId, red);

    const prefill = fieldsOf(await kit.prefill(codOrderId));
    const wholePack = await kit.quote(
      codOrderId,
      await kit.draftOf(codOrderId, [{ itemId: reds.itemId, quantity: 1 }]),
    );
    const exchange = await kit.exchange(codOrderId, [reds], [packLine(pack, [blue, cap])]);
    await goods.expectStockMatchesUnits(exchange.codOrderId);
    await kit.sent(exchange);

    const inPack = { itemId: reds.itemId, quantity: 1, pack: { variantId: pack, label: named('Swapped pack') } };
    expect(prefill['returnable']).toMatchObject([
      { ...inPack, componentId: idOf(reds), variantId: red, unitPrice: 1_600 },
      { ...inPack, variantId: cap, unitPrice: 800 },
    ]);
    expect(refusalOf(wholePack)).toEqual([422, C.PACK_PRODUCT_REQUIRED]);
    expect(exchange.amounts.credit).toBe(1_600);
    expect(await kit.returnsOf(codOrderId)).toMatchObject([
      { kind: 'exchange', state: 'planned', units: { [idOf(reds)]: 1 } },
    ]);
    expect(
      (await goods.itemsOf(exchange.codOrderId)).flatMap(({ components }) =>
        components.map(({ variantId }) => variantId),
      ),
    ).toEqual([blue, cap]);
    expect(fakes.finds.creates.at(-1)?.exchangeGoods).toEqual([{ label: named('Swapped red'), quantity: 1 }]);
  });

  it('takes back a pack recorded without its products as one line, under its own name', async () => {
    const { codOrderId, pack } = await twoPacks('From before');
    await kit
      .api()
      .sql(
        'DELETE FROM cod_order_item_component WHERE "itemId" IN (SELECT id FROM cod_order_item WHERE "codOrderId" = $1)',
        [codOrderId],
      );
    const itemId = await kit.lineOf(codOrderId);

    const view = await kit.viewOf(codOrderId);
    const returnId = await kit.opened(codOrderId, { itemId, quantity: 1 });
    const answer = await processing.processReturn(returnId, arrived(pack, 1));

    expect(view.items).toMatchObject([{ itemId, componentId: null, pack: null, variantId: pack, left: 2 }]);
    expect(answer.status).toBe(200);
    expect(await linesToldOf(codOrderId)).toEqual([[[pack, 1, 0, 0]]]);
    expect(await kit.leftOf(codOrderId)).toEqual({ status: 'ok', left: [1] });
  });

  it('never shows a return of a pack to another business', async () => {
    const { codOrderId, cap } = await twoPacks('Private');
    const returnId = await kit.opened(codOrderId, await unitOf(codOrderId, cap));
    await kit.api().asOwner(suite.fixtures.b);

    const answers = [
      await kit.one(returnId),
      await kit.returnable(codOrderId),
      await processing.processReturn(returnId, arrived(cap, 1)),
    ];

    expect(answers.map(codeOf)).toEqual(answers.map(() => [404, C.NOT_FOUND]));
    expect(await kit.idsOf()).toEqual([]);
    expect((await kit.returnsOf(codOrderId)).map(({ state }) => state)).toEqual(['open']);
  });
});
