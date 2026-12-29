import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { whileStockIsHeld } from '../../../order-intake/tests/integration/deadlock-kit';
import { type PackOfShirtAndCap, packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit, type PreviewBody } from './order-edit-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(926, 'test-order-edit-packs', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const goods = packGoodsKit(suite);
const store = (): StoreFixture => suite.fixtures.a.stores[0];
type Lines = Parameters<typeof goods.place>[1];

const bodyWith = async (codOrderId: string, lines: Lines, client: Record<string, unknown> = {}) => {
  const body = await kit.bodyOf(codOrderId, lines);
  return { ...body, client: { ...body.client, ...client } };
};
const edited = async (codOrderId: string, lines: Lines, client?: Record<string, unknown>): Promise<PreviewBody> => {
  const { seen, answer } = await kit.editAtPreview(codOrderId, await bodyWith(codOrderId, lines, client));
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  await goods.expectStockMatchesUnits(codOrderId);
  return seen;
};
const allocatedOf = async ({ red, blue, cap }: PackOfShirtAndCap) =>
  Promise.all([red, blue, cap].map(async (variantId) => (await goods.stockOf(variantId))?.allocated));
const sharesOf = async (codOrderId: string) =>
  (await goods.itemsOf(codOrderId)).map(({ totalPrice, components }) => [
    totalPrice,
    components.map(({ listPrice, shareTotal }) => [listPrice, shareTotal]),
  ]);
const everything = async (codOrderId: string) => ({
  row: await kit.rowOf(codOrderId),
  items: await goods.itemsOf(codOrderId),
  lines: await goods.vendureLinesOf(codOrderId),
  timeline: await kit.editRowsOf(codOrderId),
});
const price = (variantId: string, amount: number) =>
  kit.http().sql('UPDATE product_variant_price SET price = $2 WHERE "variantId" = $1', [variantId, amount]);
const redAndCapNoLongerFit = ({ pack, blue }: PackOfShirtAndCap) =>
  kit
    .http()
    .sql('UPDATE catalog_pack_option SET "variantId" = $1 WHERE "packVariantId" = $2 AND "variantId" IS NULL', [
      blue,
      pack,
    ]);

describe('editing an order with packs', () => {
  beforeEach(() => kit.http().asOwner(suite.fixtures.a));

  it('another colour takes one hold and gives the other back, at the same total, and the timeline names the pack', async () => {
    const made = await goods.aShirtAndCap(store(), 'Recoloured');
    const id = await goods.place(store(), [packLine(made.pack, [made.red, made.cap])]);
    const before = await kit.rowOf(id);

    const seen = await edited(id, [packLine(made.pack, [made.blue, made.cap])]);

    expect(seen.after.total).toBe(before['total']);
    expect(await allocatedOf(made)).toEqual([0, 1, 1]);
    expect(await kit.editRowsOf(id)).toMatchObject([
      { changedFields: ['items'], contentsChanged: [made.pack], qtyChanges: [] },
    ]);
  });

  it('one red and one blue, one more red: the pack goes from 2 to 3, red from 1 to 2, blue stays', async () => {
    const made = await goods.aShirtAndCap(store(), 'Two colours');
    const [red, blue] = [made.red, made.blue].map((shirt) => packLine(made.pack, [shirt, made.cap]));
    if (red === undefined || blue === undefined) throw new Error('no lines');
    const id = await goods.place(store(), [red, blue]);

    await edited(id, [{ ...red, quantity: 2 }, blue]);

    expect(await allocatedOf(made)).toEqual([2, 1, 3]);
    expect((await goods.vendureLinesOf(id)).map(({ variantId, quantity }) => [variantId, quantity])).toEqual(
      expect.arrayContaining([
        [made.pack, 3],
        [made.red, 2],
        [made.blue, 1],
        [made.cap, 3],
      ]),
    );
    expect(await kit.editRowsOf(id)).toMatchObject([{ contentsChanged: [], qtyChanges: [`${made.pack}:2:3`] }]);
  });

  it('a pack that changed since keeps what the order has for a new quantity, and a new line needs what it holds today', async () => {
    const made = await goods.aShirtAndCap(store(), 'Changed since');
    const old = packLine(made.pack, [made.red, made.cap]);
    const id = await goods.place(store(), [old]);
    await redAndCapNoLongerFit(made);

    await edited(id, [{ ...old, quantity: 2 }]);
    const { row, items, lines } = await everything(id);
    await edited(id, [{ ...old, quantity: 2 }], { phone: '+213555998877' });

    expect(await goods.vendureLinesOf(id)).toEqual(lines);
    expect((await goods.itemsOf(id)).map(({ quantity, totalPrice }) => [quantity, totalPrice])).toEqual(
      items.map(({ quantity, totalPrice }) => [quantity, totalPrice]),
    );
    expect(row).toMatchObject({ itemCount: 2 });
    const another = await goods.place(store(), [{ variantId: made.cap, quantity: 1 }]);
    const refused = await kit.preview(another, await bodyWith(another, [old]));
    expect([refused.status, fieldsOf(refused)['code']]).toEqual([422, C.PACK_REFUSED]);
  });

  it('shares follow the list prices of the day the pack was sold, also when a free one is paid later', async () => {
    const made = await goods.aShirtAndCap(store(), 'Shared');
    const line = packLine(made.pack, [made.red, made.cap]);
    await price(made.pack, 0);
    const id = await goods.place(store(), [line]);
    const free = await sharesOf(id);
    await price(made.pack, 2_400);
    await price(made.red, 500);

    await edited(id, [{ ...line, quantity: 2 }]);

    expect(free).toEqual([
      [
        0,
        [
          [2_000, 0],
          [1_000, 0],
        ],
      ],
    ]);
    expect(await sharesOf(id)).toEqual([
      [
        4_800,
        [
          [2_000, 3_200],
          [1_000, 1_600],
        ],
      ],
    ]);
  });

  it('refuses a pack one product of which is short, and writes nothing', async () => {
    const made = await goods.aShirtAndCap(store(), 'Short', 1);
    const line = packLine(made.pack, [made.red, made.cap]);
    const id = await goods.place(store(), [line]);
    const before = await everything(id);
    const body = await bodyWith(id, [{ ...line, quantity: 2 }]);
    const { after } = fieldsOf(await kit.preview(id, body)) as unknown as PreviewBody;

    const refused = await kit.edit(id, { ...body, expectedTotal: after.total });

    expect([refused.status, fieldsOf(refused)['code']]).toEqual([422, C.ORDER_OUT_OF_STOCK]);
    expect(await everything(id)).toEqual(before);
    expect(await allocatedOf(made)).toEqual([1, 0, 1]);
  });

  it('leaves lines, rows and stock as they were when what is in the packs cannot be recorded after Vendure took the lines', async () => {
    const made = await goods.aShirtAndCap(store(), 'Unrecorded');
    const id = await goods.place(store(), [packLine(made.pack, [made.red, made.cap])]);
    const before = await everything(id);
    const body = await bodyWith(id, [packLine(made.pack, [made.blue, made.cap])]);
    const { after } = fieldsOf(await kit.preview(id, body)) as unknown as PreviewBody;
    await kit
      .http()
      .sql(
        `ALTER TABLE cod_order_item_component ADD CONSTRAINT refuse_blue CHECK ("variantId" <> ${made.blue}) NOT VALID`,
      );

    const refused = await kit
      .edit(id, { ...body, expectedTotal: after.total })
      .finally(() => kit.http().sql('ALTER TABLE cod_order_item_component DROP CONSTRAINT refuse_blue'));

    expect(refused.status).toBe(500);
    expect(await everything(id)).toEqual(before);
    expect(await allocatedOf(made)).toEqual([1, 0, 1]);
    await goods.expectStockMatchesUnits(id);
  });

  it('gives the last unit to the first of two edits that want it, one in a pack and one alone', async () => {
    const made = await goods.aShirtAndCap(store(), 'Contested', 1);
    const cap = { variantId: made.cap, quantity: 1 };
    const other = await goods.aShirtAndCap(store(), 'Contested beside');
    const beside = { variantId: other.cap, quantity: 1 };
    const [inPack, alone] = [
      await goods.place(store(), [beside], '0555777001'),
      await goods.place(store(), [beside], '0555777002'),
    ];
    const readyBody = async (id: string, lines: Lines) => {
      const body = await bodyWith(id, lines);
      const { after } = fieldsOf(await kit.preview(id, body)) as unknown as PreviewBody;
      return { ...body, expectedTotal: after.total };
    };
    const first = await readyBody(inPack, [beside, packLine(made.pack, [made.red, made.cap])]);
    const second = await readyBody(alone, [beside, cap]);

    const answers = await whileStockIsHeld(suite.app, made.cap, [
      () => kit.edit(inPack, first),
      () => kit.edit(alone, second),
    ]);

    expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [200, undefined],
      [422, C.ORDER_OUT_OF_STOCK],
    ]);
    expect(await allocatedOf(made)).toEqual([1, 0, 1]);
    await goods.expectStockMatchesUnits(inPack);
    await goods.expectStockMatchesUnits(alone);
  });
});

describe('editing an order whose packs were sold before their contents were kept (D6724)', () => {
  beforeEach(() => kit.http().asOwner(suite.fixtures.a));

  const anOrderFromBefore = async (name: string) => {
    const made = await goods.aShirtAndCap(store(), name);
    const id = await goods.place(store(), [packLine(made.pack, [made.red, made.cap])]);
    await kit.http().sql(
      `DELETE FROM cod_order_item_component
        WHERE "itemId" IN (SELECT id FROM cod_order_item WHERE "codOrderId" = $1)`,
      [id],
    );
    return { made, id, line: { variantId: made.pack, quantity: 1 } };
  };

  it('still reads as a pack on the order page, so staff can say what is in it', async () => {
    const { made, id } = await anOrderFromBefore('Read before');

    const detail = fieldsOf(await kit.http().rest('GET', `/orders/${id}/detail`));

    expect(detail['items']).toMatchObject([{ variantId: made.pack, isPack: true, contents: null, components: [] }]);
  });

  it('takes a new name, note and street address, and asks what is in the pack for anything that prices it', async () => {
    const { id, line } = await anOrderFromBefore('From before');

    const { answer } = await kit.editAtPreview(
      id,
      await bodyWith(id, [line], { name: 'Amina C.', note: 'Call first', address: 'Rue 5' }),
    );
    const asked = [
      await kit.preview(id, await bodyWith(id, [{ ...line, quantity: 2 }])),
      await kit.preview(id, await bodyWith(id, [line], { phone: '+213555998866' })),
      await kit.preview(id, await bodyWith(id, [line], { deliveryType: 'stopdesk' })),
    ];

    expect(answer.status).toBe(200);
    expect(asked.map((refused) => [refused.status, fieldsOf(refused)['lineProblems']])).toEqual(
      asked.map(() => [422, [{ variantId: line.variantId, reason: 'choice-needed', line: 0 }]]),
    );
  });

  it('records them once staff say what they are', async () => {
    const { made, id } = await anOrderFromBefore('Told since');

    await edited(id, [packLine(made.pack, [made.blue, made.cap])]);

    expect(await kit.editRowsOf(id)).toMatchObject([{ contentsChanged: [made.pack] }]);
    expect(await allocatedOf(made)).toEqual([0, 1, 1]);
  });
});

describe('merging two orders with packs', () => {
  it('adds up the same choice, keeps one the pack no longer allows, and shares at the prices both were sold at', async () => {
    const made = await goods.aShirtAndCap(store(), 'Merged');
    const [red, blue] = [made.red, made.blue].map((shirt) => packLine(made.pack, [shirt, made.cap]));
    if (red === undefined || blue === undefined) throw new Error('no lines');
    const kept = await goods.place(store(), [blue], '0555777003');
    const merged = await goods.place(store(), [red, blue], '0555777003');
    await redAndCapNoLongerFit(made);
    await price(made.red, 500);
    await price(made.cap, 500);
    await kit.http().asOwner(suite.fixtures.a);

    const answer = await kit.http().rest('POST', `/orders/${merged}/merge`);

    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    expect(await allocatedOf(made)).toEqual([1, 2, 3]);
    expect((await goods.itemsOf(kept)).map(({ quantity }) => quantity)).toEqual([2, 1]);
    expect(await sharesOf(kept)).toEqual([
      [
        4_800,
        [
          [2_000, 3_200],
          [1_000, 1_600],
        ],
      ],
      [
        2_400,
        [
          [2_000, 1_600],
          [1_000, 800],
        ],
      ],
    ]);
    await goods.expectStockMatchesUnits(kept);
  });
});
