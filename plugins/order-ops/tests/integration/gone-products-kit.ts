import type { StoreFixture } from '@cod/testing';
import { ProductService } from '@vendure/core';
import { beforeAll, expect } from 'vitest';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aTrackedVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { packGoodsKit } from '../../../order-intake/tests/integration/pack-goods-kit';
import { orderEditKit, type PreviewBody } from './order-edit-kit';
import type { PlacedOrder } from './order-process-kit';
import { fieldsOf } from './settings-api-kit';

export const SHIRT_PRICE = 1_500;
export const CAP_PRICE = 800;
export const DELIVERY = 500;
export const DELIVERY_TO_ORAN = 700;
export const ORAN = { wilayaCode: '31', communeOns: '3101' } as const;

const SET_DELIVERY_SQL = `UPDATE delivery_fee_rate SET "overrideHome" = CASE "provinceCode" WHEN $1 THEN $2::int ELSE $3::int END`;

export type OffSale = 'disabled' | 'deleted';

type PackGoods = ReturnType<typeof packGoodsKit>;
type Lines = Parameters<PackGoods['place']>[1];

export interface ShirtAndCap {
  readonly shirt: string;
  readonly cap: string;
}

export function goneProductsKit(
  suite: IntakeSuite,
  kit: ReturnType<typeof orderEditKit>,
  goods: ReturnType<typeof packGoodsKit>,
) {
  const store = (): StoreFixture => suite.fixtures.a.stores[0];
  const sql = (statement: string, parameters: readonly unknown[]) => kit.http().sql(statement, parameters);

  beforeAll(() => sql(SET_DELIVERY_SQL, [ORAN.wilayaCode, DELIVERY_TO_ORAN, DELIVERY]));

  const aShirtAndACap = async (name: string): Promise<ShirtAndCap> => {
    const tracked = (what: string, listPrice: number) =>
      aTrackedVariant(suite.app, store(), `${name} ${what}`, { listPrice, stockOnHand: 10 });
    return { shirt: await tracked('shirt', SHIRT_PRICE), cap: await tracked('cap', CAP_PRICE) };
  };

  const productOf = async (variantId: string): Promise<number> => {
    const [row] = await kit
      .http()
      .sql<{ productId: number }>('SELECT "productId" FROM product_variant WHERE id = $1', [variantId]);
    if (row === undefined) throw new Error(`variant ${variantId} has no product`);
    return row.productId;
  };

  const takeOffSale = async (variantId: string, how: OffSale): Promise<void> => {
    const productId = await productOf(variantId);
    if (how === 'disabled') {
      await sql('UPDATE product SET enabled = false WHERE id = $1', [productId]);
      return;
    }
    await suite.app.get(ProductService).softDelete(await storeContext(suite.app, store(), 'admin'), productId);
  };

  const place = async (lines: Lines, phone?: string): Promise<PlacedOrder> => {
    const codOrderId = await goods.place(store(), lines, phone);
    return { codOrderId, orderId: String((await kit.rowOf(codOrderId))['orderId']) };
  };

  const bodyWith = async ({ codOrderId }: PlacedOrder, lines: Lines, client: Record<string, unknown> = {}) => {
    const body = await kit.bodyOf(codOrderId, lines);
    return { ...body, client: { ...body.client, ...client } };
  };

  const edited = async (order: PlacedOrder, lines: Lines, client?: Record<string, unknown>): Promise<PreviewBody> => {
    const { seen, answer } = await kit.editAtPreview(order.codOrderId, await bodyWith(order, lines, client));
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    await goods.expectStockMatchesUnits(order.codOrderId);
    await expectOneTotal(order, seen.after.total);
    return seen;
  };

  const expectOneTotal = async ({ codOrderId, orderId }: PlacedOrder, total: number): Promise<void> => {
    const { total: inVendure, payments } = await kit.vendureOf(orderId);
    expect((await kit.rowOf(codOrderId))['total']).toBe(total);
    expect(inVendure).toBe(total);
    expect(payments).toEqual([{ amount: total, state: 'Authorized' }]);
  };

  const allocatedOf = (...variantIds: readonly string[]): Promise<number[]> =>
    Promise.all(variantIds.map(async (variantId) => (await kit.stockOf(variantId)).allocated));

  const everythingOf = async ({ codOrderId, orderId }: PlacedOrder): Promise<Record<string, unknown>> => ({
    row: await kit.rowOf(codOrderId),
    items: await goods.itemsOf(codOrderId),
    vendure: await kit.vendureOf(orderId),
    timeline: await kit.editRowsOf(codOrderId),
  });

  const refusalOf = async (
    order: PlacedOrder,
    lines: Lines,
    client?: Record<string, unknown>,
  ): Promise<readonly unknown[]> => {
    const before = await everythingOf(order);
    const answer = await kit.edit(order.codOrderId, await bodyWith(order, lines, client));
    expect(await everythingOf(order)).toEqual(before);
    return [answer.status, fieldsOf(answer)['code']];
  };

  return {
    ...{ store, aShirtAndACap, takeOffSale, productOf, place, bodyWith, edited, expectOneTotal, allocatedOf },
    ...{ everythingOf, refusalOf },
  };
}
