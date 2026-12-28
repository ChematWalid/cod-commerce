import type { StoreFixture } from '@cod/testing';
import { ProductVariantService } from '@vendure/core';
import gql from 'graphql-tag';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aTrackedVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import type { orderDispatchKit } from './order-dispatch-kit';
import type { orderEditKit } from './order-edit-kit';
import { orderProcessKit } from './order-process-kit';

export function dispatchStockKit(
  suite: IntakeSuite,
  kit: ReturnType<typeof orderEditKit>,
  dispatch: ReturnType<typeof orderDispatchKit>,
) {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];

  const confirmedOf = async (variantId: string, quantity: number) => {
    const order = { ...(await orderProcessKit(suite).place(store(), variantId, quantity)), storeId: store().id };
    await kit.move(store(), order.orderId, 'Confirmed');
    return order;
  };

  type TokenLine = Parameters<typeof kit.placeToken>[1]['lines'][number];

  const confirmedOrderOf = async (lines: readonly TokenLine[], phone: string) => {
    const token = {
      total: lines.reduce((sum, { quantity, unitPrice }) => sum + quantity * unitPrice, 500),
      shipping: 500,
      lines: [...lines],
      addons: [],
      discounts: [],
      applied: [],
      historyPriced: true,
      delivery: 'resolved' as const,
    };
    const order = { ...(await kit.placeToken(store(), token, phone)), storeId: store().id };
    await kit.move(store(), order.orderId, 'Confirmed');
    return order;
  };
  const lineOf = (variantId: string): TokenLine => ({
    variantId,
    quantity: 1,
    unitPrice: 900,
    originalPrice: 900,
    offerIds: [],
  });

  const orderOfOneUnitOf = (variantIds: readonly string[], phone: string) =>
    confirmedOrderOf(variantIds.map(lineOf), phone);

  const boughtAndGiftedUnitOf = (variantId: string, phone: string) => {
    const line = lineOf(variantId);
    const giftLine = { ...line, unitPrice: 0, offerIds: ['635'], giftOfferId: '635' };
    return confirmedOrderOf([line, giftLine], phone);
  };

  const recount = (variantId: string, onHand: number) =>
    kit.http().sql('UPDATE stock_level SET "stockOnHand" = $2 WHERE "productVariantId" = $1', [variantId, onHand]);

  const cappedBesideRival = async (name: string) => {
    const variantId = await aTrackedVariant(suite.app, store(), name, { listPrice: 900, stockOnHand: 3 });
    const capped = await confirmedOf(variantId, 2);
    const fulfilmentId = await dispatch.opened(a(), capped);
    await dispatch.ship(a(), { ...capped, fulfilmentId });
    const rival = await confirmedOf(variantId, 1);
    await recount(variantId, 0);
    await dispatch.undispatch(a(), { ...capped, fulfilmentId, actor: { actorKind: 'staff' } });
    return { variantId, capped, rival };
  };

  const shownToOthers = async (variantId: string) => {
    const { adminClient } = suite.environment;
    await adminClient.asSuperAdmin();
    const { productVariants } = await adminClient.query<{ productVariants: { items: unknown[] } }>(
      gql`
        query ListedStock($id: String!) {
          productVariants(options: { filter: { id: { eq: $id } } }) {
            items {
              stockOnHand
              stockAllocated
            }
          }
        }
      `,
      { id: variantId },
    );
    const shopper = await storeContext(suite.app, store());
    const variants = suite.app.get(ProductVariantService);
    const variant = await variants.findOne(shopper, variantId);
    if (variant === undefined) throw new Error(`variant ${variantId} is not on sale`);
    return {
      level: await kit.stockOf(variantId),
      list: productVariants.items,
      storefront: await variants.getDisplayStockLevel(shopper, variant),
    };
  };

  return { boughtAndGiftedUnitOf, cappedBesideRival, confirmedOf, orderOfOneUnitOf, recount, shownToOthers };
}
