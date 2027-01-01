import { randomUUID } from 'node:crypto';
import type { PublicOrderDraftInput } from '@cod/shared';
import { type BusinessFixture, makePack, type StoreFixture } from '@cod/testing';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { expect } from 'vitest';
import { type ItemWithComponents, orderUnitsOf } from '../../domain/order-units';
import type { CodOrderItemComponentRow } from '../../domain/rows';
import { stockUnitsOf } from '../../domain/stock-units';
import { heldUnitsOfLines } from '../../infrastructure/vendure/held-units';
import {
  accepted,
  aDraftOf,
  type IntakeSuite,
  publicQuoteOf,
  type RestAnswer,
  sql,
  submit,
} from './order-intake-http-kit';
import { aTrackedVariant, aVariant, sqlOf } from './order-mechanics-kit';

export const PACK_PRICE = 2_400;
const SHIRT_PRICE = 2_000;
const CAP_PRICE = 1_000;

export interface PackOfShirtAndCap {
  readonly pack: string;
  readonly red: string;
  readonly blue: string;
  readonly cap: string;
}

export interface VendureLine {
  readonly id: number;
  readonly variantId: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly isContent: boolean | null;
}

export type StoredItem = Omit<ItemWithComponents, 'components'> & {
  readonly components: readonly (Omit<CodOrderItemComponentRow, 'itemId'> &
    Pick<ItemWithComponents, 'acceptedQuantity'>)[];
};

type OrderItems = PublicOrderDraftInput['orderItems'];

export const packLine = (pack: string, picked: readonly string[], quantity = 1) => ({
  variantId: pack,
  quantity,
  contents: picked.map((variantId) => ({ variantId, quantity: 1 })),
});

export interface PackOfShirts {
  readonly pack: string;
  readonly red: string;
  readonly blue: string;
  readonly other: string;
}

export async function aPackOfShirts(
  { app, fixtures }: IntakeSuite,
  store: StoreFixture,
  name: string,
): Promise<PackOfShirts> {
  const made = {
    pack: await aVariant(app, store, `${name} pack`, PACK_PRICE),
    red: await aVariant(app, store, `${name} red`, SHIRT_PRICE),
    blue: await aVariant(app, store, `${name} blue`, SHIRT_PRICE),
    other: await aVariant(app, store, `${name} other`, SHIRT_PRICE),
  };
  const where = { business: fixtures.a, store, packVariantId: made.pack };
  await makePack(sqlOf(app), where, [{ variantIds: [made.red, made.blue], quantity: 1 }]);
  return made;
}

export const packLines = (pack: string, ...picked: readonly string[]): OrderItems =>
  picked.map((variantId) => packLine(pack, [variantId]));

export function packGoodsKit(suite: IntakeSuite) {
  const businessOf = (store: StoreFixture): BusinessFixture =>
    suite.fixtures.b.stores.includes(store) ? suite.fixtures.b : suite.fixtures.a;
  const packOf = async (store: StoreFixture, name: string, places: Parameters<typeof makePack>[2]): Promise<string> => {
    const packVariantId = await aVariant(suite.app, store, `${name} pack`, PACK_PRICE);
    const query = (statement: string, parameters: readonly unknown[]) => sql(suite.app, statement, parameters);
    await makePack(query, { business: businessOf(store), store, packVariantId }, places);
    return packVariantId;
  };

  const aShirtAndCap = async (store: StoreFixture, name: string, stockOnHand = 10): Promise<PackOfShirtAndCap> => {
    const tracked = (what: string, listPrice: number) =>
      aTrackedVariant(suite.app, store, `${name} ${what}`, { listPrice, stockOnHand });
    const red = await tracked('red', SHIRT_PRICE);
    const blue = await tracked('blue', SHIRT_PRICE);
    const cap = await tracked('cap', CAP_PRICE);
    const places = [
      { variantIds: [red, blue], quantity: 1 },
      { variantIds: [cap], quantity: 1 },
    ];
    return { red, blue, cap, pack: await packOf(store, name, places) };
  };

  const quoted = async (store: StoreFixture, orderItems: OrderItems, phone = '0555123456') => {
    const draft = aDraftOf({ variantId: '', phone, deviceId: randomUUID(), extra: { orderItems } });
    const { quoteToken } = await publicQuoteOf(suite.app, businessOf(store), store, draft);
    if (quoteToken === null) throw new Error('the cart got no token');
    return { ...draft, quoteToken };
  };
  const submitted = (store: StoreFixture, draft: PublicOrderDraftInput): Promise<RestAnswer> =>
    submit(suite.app, store.id, draft);
  const placeAnswer = async (store: StoreFixture, orderItems: OrderItems, phone?: string): Promise<RestAnswer> =>
    submitted(store, await quoted(store, orderItems, phone));
  const place = async (store: StoreFixture, orderItems: OrderItems, phone?: string): Promise<string> => {
    const answer = await placeAnswer(store, orderItems, phone);
    expect(answer.status, JSON.stringify(answer.body)).toBe(201);
    return accepted(answer).id;
  };

  const vendureLinesOf = (codOrderId: string): Promise<VendureLine[]> =>
    sql<VendureLine>(
      suite.app,
      `SELECT line.id, line."productVariantId"::text AS "variantId", line.quantity,
              line."customFieldsQuotedunitprice" AS "unitPrice", line."customFieldsIspackcontent" AS "isContent"
         FROM order_line line JOIN cod_order placed ON placed."orderId" = line."orderId"
        WHERE placed.id = $1 AND line.quantity > 0 ORDER BY line."productVariantId", line.id`,
      [codOrderId],
    );

  const itemsOf = (codOrderId: string): Promise<StoredItem[]> =>
    sql<StoredItem>(
      suite.app,
      `SELECT item.id::text AS id, item."productId"::text AS "productId", item."variantId"::text AS "variantId",
              item.quantity, item."acceptedQuantity", item."totalPrice",
              COALESCE((SELECT json_agg(json_build_object(
                  'id', held.id::text, 'productId', held."productId"::text, 'variantId', held."variantId"::text,
                  'quantity', held.quantity, 'acceptedQuantity', held."acceptedQuantity", 'listPrice', held."listPrice", 'shareTotal', held."shareTotal",
                  'businessId', held."businessId"::text, 'storeId', held."storeId"::text) ORDER BY held."variantId")
                FROM cod_order_item_component held WHERE held."itemId" = item.id), '[]'::json) AS components
         FROM cod_order_item item WHERE item."codOrderId" = $1 ORDER BY item.id`,
      [codOrderId],
    );

  const componentCount = async (): Promise<number> =>
    (await sql<{ n: number }>(suite.app, 'SELECT count(*)::int AS n FROM cod_order_item_component'))[0]?.n ?? 0;

  const stockOf = async (variantId: string) =>
    (
      await sql<{ onHand: number; allocated: number }>(
        suite.app,
        `SELECT "stockOnHand" AS "onHand", "stockAllocated" AS allocated FROM stock_level WHERE "productVariantId" = $1`,
        [variantId],
      )
    )[0];

  const unitsOf = (units: readonly { variantId: string; quantity: number }[]) =>
    stockUnitsOf({ lines: units.map(({ variantId, quantity }) => ({ productVariantId: variantId, quantity })) });

  const expectLinesMatchUnits = async (codOrderId: string) => {
    const [items, lines] = [await itemsOf(codOrderId), await vendureLinesOf(codOrderId)];
    const contents = lines.filter(({ isContent }) => isContent === true);
    expect(unitsOf(contents)).toEqual(unitsOf(items.flatMap(({ components }) => components)));
    expect(contents.map(({ unitPrice }) => unitPrice)).toEqual(contents.map(() => 0));
    return { items, lines };
  };

  const expectStockMatchesUnits = async (codOrderId: string): Promise<void> => {
    const { items, lines } = await expectLinesMatchUnits(codOrderId);
    const ctx = await suite.app.get(RequestContextService).create({ apiType: 'admin' });
    const held = await heldUnitsOfLines(
      suite.app.get(TransactionalConnection),
      ctx,
      lines.map(({ id }) => id),
    );
    const packs = new Set(items.filter(({ components }) => components.length > 0).map(({ variantId }) => variantId));
    const goods = lines.filter(({ variantId }) => !packs.has(variantId));
    const allocated = goods.map(({ id, variantId }) => ({ variantId, quantity: held.get(String(id)) ?? 0 }));
    expect(unitsOf(allocated)).toEqual(unitsOf(orderUnitsOf(items)));
  };

  return {
    ...{
      aShirtAndCap,
      packOf,
      quoted,
      submitted,
      placeAnswer,
      place,
      vendureLinesOf,
      itemsOf,
      componentCount,
      stockOf,
    },
    ...{ expectLinesMatchUnits, expectStockMatchesUnits },
  };
}
