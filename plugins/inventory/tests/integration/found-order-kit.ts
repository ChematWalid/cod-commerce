import { DISPATCH_ROUTES as R } from '@cod/shared';
import { expect } from 'vitest';
import { pathOf } from '../../../carriers/tests/integration/carriers-kit';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import type { orderStockKit } from './order-stock-kit';
import type { parcelDoubtKit } from './parcel-doubt-kit';

export interface OwnOrder extends ConfirmedOrder {
  readonly parcelId: string;
}

export function foundOrderKit(
  dispatching: ReturnType<typeof dispatchKit>,
  kit: ReturnType<typeof orderStockKit>,
  { settle, takeOver, forgetAnswer }: ReturnType<typeof parcelDoubtKit>,
) {
  const ownOrdersOf = ({ codOrderId }: ConfirmedOrder): Promise<OwnOrder[]> =>
    kit.sql<OwnOrder>(
      `SELECT made.id::text AS "codOrderId", made."orderId"::text AS "orderId", made."storeId"::text AS "storeId",
         parcel.id::text AS "parcelId"
       FROM cod_order made JOIN parcel ON parcel."codOrderId" = made.id
       WHERE made."foundParcelOfOrderId" = $1 ORDER BY made.id`,
      [codOrderId],
    );
  const onlyOwnOrderOf = async (order: ConfirmedOrder): Promise<OwnOrder> => {
    const made = await ownOrdersOf(order);
    expect(made).toHaveLength(1);
    return made[0] as OwnOrder;
  };
  const foundByTheCarrier = async (order: ConfirmedOrder, parcelId: string): Promise<OwnOrder> => {
    await forgetAnswer(parcelId);
    await takeOver();
    const made = await onlyOwnOrderOf(order);
    await kit.consume(made);
    return made;
  };
  const doubtsOf = async ({ codOrderId }: ConfirmedOrder) =>
    (await dispatching.api().rest('GET', pathOf(R.doubts, codOrderId))).body;
  const detailOf = async ({ codOrderId }: ConfirmedOrder) =>
    (await dispatching.api().rest('GET', `/orders/${codOrderId}/detail`)).body;
  const makeFor = (order: ConfirmedOrder, parcelId: string) => settle(order, { parcelId, answer: 'carrierHasIt' });

  const MONEY = ['total', 'discountTotal', 'shippingPriceSource', 'itemCount', 'hasDiscount'] as const;
  const moneyOf = async (order: ConfirmedOrder) => {
    const row = await dispatching.orderRowOf(order);
    return Object.fromEntries(MONEY.map((column) => [column, row[column]]));
  };
  const linesOf = ({ codOrderId }: ConfirmedOrder) =>
    kit.sql(
      `SELECT "variantId"::text AS "variantId", quantity, "unitPrice", "totalPrice", kind, "giftOfferId"::text AS gift,
         "addonOfferId"::text AS addon, "parentVariantId"::text AS parent
       FROM cod_order_item WHERE "codOrderId" = $1 ORDER BY id`,
      [codOrderId],
    );
  const vendureTotalOf = async ({ orderId }: ConfirmedOrder) =>
    (
      await kit.sql<{ total: number }>(
        'SELECT "subTotalWithTax" + "shippingWithTax" AS total FROM "order" WHERE id = $1',
        [orderId],
      )
    )[0]?.total;

  return {
    ...{ ownOrdersOf, onlyOwnOrderOf, foundByTheCarrier, doubtsOf, detailOf, makeFor },
    ...{ moneyOf, linesOf, vendureTotalOf },
  };
}
