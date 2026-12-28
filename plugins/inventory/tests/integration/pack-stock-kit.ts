import type { ConfirmedOrder } from '../../../carriers/tests/integration/dispatch-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import type { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import type { orderStockKit } from './order-stock-kit';

export function packStockKit(
  suite: IntakeSuite,
  orders: ReturnType<typeof orderEditKit>,
  kit: ReturnType<typeof orderStockKit>,
) {
  const goods = packGoodsKit(suite);

  const ordered = async (items: Parameters<typeof goods.place>[1]): Promise<ConfirmedOrder> => {
    const store = kit.storeOf(kit.a());
    const codOrderId = await goods.place(store, items);
    const orderId = String((await orders.rowOf(codOrderId))['orderId']);
    await orders.move(store, orderId, 'Confirmed');
    return { codOrderId, orderId, storeId: store.id };
  };
  const packOf = (name: string, ...variantIds: string[]): Promise<string> =>
    goods.packOf(
      kit.storeOf(kit.a()),
      name,
      variantIds.map((variantId) => ({ variantIds: [variantId], quantity: 1 })),
    );
  const twoPacksAndAShirt = async (name: string) => {
    const { variantId: shirt } = await kit.counted(`${name} shirt`);
    const { variantId: cap } = await kit.counted(`${name} cap`, { price: 400 });
    const pack = await packOf(name, shirt, cap);
    const order = await ordered([packLine(pack, [shirt, cap], 2), { variantId: shirt, quantity: 1 }]);
    return { shirt, cap, pack, order };
  };
  const outOf = ({ codOrderId }: ConfirmedOrder) =>
    kit.sql(
      `SELECT "variantId"::text AS "variantId", "outQty", "isCounted", "unitCost" FROM goods_out
       WHERE "codOrderId" = $1 ORDER BY goods_out."variantId"`,
      [codOrderId],
    );
  const journalOf = ({ codOrderId }: ConfirmedOrder) =>
    kit.sql<Record<string, unknown>>(
      `SELECT "variantId"::text AS "variantId", "itemName", reason, quantity, "unitCost" FROM inventory_movement
       WHERE "codOrderId" = $1 ORDER BY "recordedAt", id`,
      [codOrderId],
    );

  return { ordered, packOf, twoPacksAndAShirt, outOf, journalOf, expectLinesMatchUnits: goods.expectLinesMatchUnits };
}
