import { asOperationContext as asOffersContext, OfferAdminService } from '@cod/plugin-offers';
import {
  type OfferInput,
  publicOrderDraftSchema,
  type QuoteRequestInput,
  quoteRequestOfDraft,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import { isGraphQlErrorResult, type Order, OrderModifier, OrderService, TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { accepted, aQuotedDraft, sql, submit } from '../../../order-intake/tests/integration/order-intake-http-kit';
import {
  aStockLocation,
  aTrackedVariant,
  orderOf,
  storeContext,
} from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { spikeEdit, type WantedQuantities } from './edit-spike-kit';
import { orderProcessKit, orderProcessSuite } from './order-process-kit';

/*
 * Task 4 spike (D4302): which edit of a placed COD order is exact on Vendure 3.8.1. Path (b), a guarded direct edit
 * through Vendure's services (`edit-spike-kit.ts`), is proven here; path (a) (`Modifying` + `modifyOrder`) is shown to
 * need a refund for every price-lowering edit, which a COD order has no money for.
 */

const suite = orderProcessSuite(948, 'test-order-ops-edit-spike');
const kit = orderProcessKit(suite);
const store = () => suite.fixtures.a.stores[0];
const scope = () => ({ businessId: toBusinessId(suite.fixtures.a.businessId), storeId: toStoreId(store().id) });

/** A placed two-or-more-line order and the quote request its cart was priced with (the edit's base). */
interface SpikeOrder {
  readonly codOrderId: string;
  readonly orderId: string;
  readonly base: QuoteRequestInput;
}

let kaftan: string;
let scarf: string;
let belt: string;

async function anOffer(input: OfferInput): Promise<void> {
  const ctx = asOffersContext(await storeContext(suite.app, store(), 'admin'));
  const offers = suite.app.get(OfferAdminService);
  const draft = await offers.createDraft(ctx, scope(), input);
  await offers.publish(ctx, scope(), draft.id);
}

async function placeOrder(items: WantedQuantities): Promise<SpikeOrder> {
  const orderItems = Object.entries(items).map(([variantId, quantity]) => ({ variantId, quantity }));
  const spec = { variantId: kaftan, extra: { orderItems } };
  const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, store(), spec);
  const answer = await submit(suite.app, store().id, draft);
  if (answer.status !== 201) throw new Error(`placement answered ${String(answer.status)}`);
  const codOrderId = accepted(answer).id;
  const [row] = await sql<{ orderId: number }>(suite.app, 'SELECT "orderId" FROM cod_order WHERE id = $1', [
    codOrderId,
  ]);
  const body = quoteRequestOfDraft(publicOrderDraftSchema.parse(draft));
  const base: QuoteRequestInput = { ...body, channel: 'storefront', codes: [...(body.codes ?? [])], addons: [] };
  return { codOrderId, orderId: String(row?.orderId), base };
}

const edit = (order: SpikeOrder, wanted: WantedQuantities) =>
  spikeEdit(suite.app, store(), scope(), { orderId: order.orderId, base: order.base, wanted });

const vendureOrder = async (orderId: string): Promise<Order> =>
  orderOf(suite.app, await storeContext(suite.app, store(), 'admin'), orderId);

const paymentsOf = async (orderId: string) =>
  suite.app.get(OrderService).getOrderPayments(await storeContext(suite.app, store(), 'admin'), orderId);

/** Everything S1's process hooks write for an order: none of it may move on an edit. */
const movesOf = async (order: SpikeOrder) => ({
  events: await kit.eventsOf(order.codOrderId),
  topics: await kit.topicsOf(order.codOrderId),
  counts: await kit.countsOf(store()),
  transitions: await sql(
    suite.app,
    `SELECT id FROM history_entry WHERE "orderId" = $1 AND type = 'ORDER_STATE_TRANSITION' ORDER BY id`,
    [order.orderId],
  ),
});

/** What Vendure's discounts and lines add up to: the lines' prorated prices plus shipping is the total. */
const sumsOf = (order: Order) => ({
  linesPlusShipping: order.lines.reduce((sum, line) => sum + line.proratedLinePriceWithTax, 0) + order.shippingWithTax,
  orderDiscount: order.discounts.reduce((sum, discount) => sum - discount.amountWithTax, 0),
});

const quoteDiscountSum = (raw: string): number =>
  (JSON.parse(raw) as { amount: number }[]).reduce((sum, discount) => sum + discount.amount, 0);

beforeAll(async () => {
  await aStockLocation(suite.app, store());
  kaftan = await aTrackedVariant(suite.app, store(), 'Spike kaftan', { listPrice: 2_500, stockOnHand: 20 });
  scarf = await aTrackedVariant(suite.app, store(), 'Spike scarf', { listPrice: 1_300, stockOnHand: 20 });
  belt = await aTrackedVariant(suite.app, store(), 'Spike belt', { listPrice: 900, stockOnHand: 20 });
  await anOffer({
    kind: 'quantity',
    title: 'Two kaftans',
    config: { priceMode: 'percent', tiers: [{ quantity: 2, price: 10 }] },
    targets: [{ refType: 'variant', refId: kaftan }],
  });
  await anOffer({
    kind: 'order_discount',
    title: 'Seven off',
    config: { valueType: 'percent', value: 7 },
    targets: [],
  });
});

describe('editing a placed COD order in place (D4302 path b)', () => {
  it('raises a line to the engine total to the dinar, allocating exactly the added unit, as a non-move', async () => {
    // Arrange
    const order = await placeOrder({ [kaftan]: 1, [scarf]: 1 });
    const before = await vendureOrder(order.orderId);
    const [stockBefore, moves] = [await kit.stockOf(kaftan), await movesOf(order)];

    // Act
    const { change, order: edited } = await edit(order, { [kaftan]: 2, [scarf]: 1 });

    // Assert
    const after = await vendureOrder(order.orderId);
    expect(after.totalWithTax).toBe(change.after.total);
    expect(edited.totalWithTax).toBe(change.after.total);
    expect(change.delta).toBe(change.after.total - before.totalWithTax);
    expect(after.lines.find((line) => String(line.productVariantId) === kaftan)?.unitPriceWithTax).toBe(2_250);
    // The tier and the 7 % order discount do not combine: the raise trades the order discount for the tier.
    expect(sumsOf(before).orderDiscount).toBeGreaterThan(0);
    expect(sumsOf(after)).toEqual({
      linesPlusShipping: after.totalWithTax,
      orderDiscount: quoteDiscountSum(change.orderFields.quoteDiscounts),
    });
    expect(await kit.stockOf(kaftan)).toEqual({ ...stockBefore, allocated: stockBefore.allocated + 1 });
    expect(await paymentsOf(order.orderId)).toMatchObject([{ state: 'Authorized', amount: after.totalWithTax }]);
    expect(after).toMatchObject({ state: 'Pending', code: before.code, active: false });
    expect(after.customFields.orderNumber).toBe(before.customFields.orderNumber);
    expect(await movesOf(order)).toEqual(moves);
  });

  it('lowers a line of a confirmed order, releasing exactly the removed unit and keeping the state', async () => {
    // Arrange
    const order = await placeOrder({ [kaftan]: 2, [scarf]: 1 });
    await kit.move(store(), order.orderId, 'Confirmed', { actorKind: 'staff', actorId: 1 });
    const [stockBefore, moves] = [await kit.stockOf(kaftan), await movesOf(order)];

    // Act
    const { change } = await edit(order, { [kaftan]: 1, [scarf]: 1 });

    // Assert
    const after = await vendureOrder(order.orderId);
    expect(after.totalWithTax).toBe(change.after.total);
    expect(change.delta).toBeLessThan(0);
    expect(after.lines.find((line) => String(line.productVariantId) === kaftan)?.unitPriceWithTax).toBe(2_500);
    expect(quoteDiscountSum(change.orderFields.quoteDiscounts)).toBeGreaterThan(0);
    expect(sumsOf(after)).toEqual({
      linesPlusShipping: after.totalWithTax,
      orderDiscount: quoteDiscountSum(change.orderFields.quoteDiscounts),
    });
    expect(await kit.stockOf(kaftan)).toEqual({ ...stockBefore, allocated: stockBefore.allocated - 1 });
    expect(await paymentsOf(order.orderId)).toMatchObject([{ state: 'Authorized', amount: after.totalWithTax }]);
    expect(after.state).toBe('Confirmed');
    expect(await movesOf(order)).toEqual(moves);
  });

  it('adds a new variant line, allocating its units, at the engine total', async () => {
    // Arrange
    const order = await placeOrder({ [kaftan]: 1, [scarf]: 1 });
    const stockBefore = await kit.stockOf(belt);

    // Act
    const { change } = await edit(order, { [kaftan]: 1, [scarf]: 1, [belt]: 2 });

    // Assert
    const after = await vendureOrder(order.orderId);
    expect(after.totalWithTax).toBe(change.after.total);
    expect(after.lines.find((line) => String(line.productVariantId) === belt)?.quantity).toBe(2);
    expect(sumsOf(after).linesPlusShipping).toBe(after.totalWithTax);
    expect(await kit.stockOf(belt)).toEqual({ ...stockBefore, allocated: stockBefore.allocated + 2 });
  });

  it('refuses an increase beyond the saleable stock and leaves the order and stock untouched', async () => {
    // Arrange
    const order = await placeOrder({ [kaftan]: 1, [scarf]: 1 });
    const [before, stockBefore] = [await vendureOrder(order.orderId), await kit.stockOf(kaftan)];

    // Act
    const refused = edit(order, { [kaftan]: 500, [scarf]: 1 });

    // Assert
    await expect(refused).rejects.toMatchObject({ code: ORDER_OPS_ERROR_CODES.ORDER_OUT_OF_STOCK });
    const after = await vendureOrder(order.orderId);
    expect(after.totalWithTax).toBe(before.totalWithTax);
    expect(after.lines.map((line) => line.quantity)).toEqual(before.lines.map((line) => line.quantity));
    expect(after.customFields).toEqual(before.customFields);
    expect(await kit.stockOf(kaftan)).toEqual(stockBefore);
    expect(await paymentsOf(order.orderId)).toMatchObject([{ amount: before.totalWithTax }]);
  });

  it('serialises two concurrent edits of one order: the second reprices from the first one’s result', async () => {
    // Arrange
    const order = await placeOrder({ [kaftan]: 1, [scarf]: 1 });
    const stockBefore = await kit.stockOf(scarf);

    // Act
    const [first, second] = await Promise.all([
      edit(order, { [kaftan]: 1, [scarf]: 2 }),
      edit(order, { [kaftan]: 1, [scarf]: 3 }),
    ]);

    // Assert
    const after = await vendureOrder(order.orderId);
    const [late, early] = after.totalWithTax === second.change.after.total ? [second, first] : [first, second];
    expect(late.change.before.lines.find((line) => line.variantId === scarf)?.quantity).toBe(
      early.change.after.lines.find((line) => line.variantId === scarf)?.quantity,
    );
    expect(after.totalWithTax).toBe(late.change.after.total);
    expect(await kit.stockOf(scarf)).toEqual({
      ...stockBefore,
      allocated:
        stockBefore.allocated +
        (after.lines.find((line) => String(line.productVariantId) === scarf)?.quantity ?? 0) -
        1,
    });
  });
});

describe('why not Modifying + modifyOrder (D4302 path a)', () => {
  it('refuses a price-lowering modification without a refund of a payment a COD order never took', async () => {
    // Arrange
    const order = await placeOrder({ [kaftan]: 2 });
    const outer = await storeContext(suite.app, store(), 'admin');
    const rollback = new Error('spike rollback');
    let errorCode: string | undefined;

    // Act
    const run = suite.app.get(TransactionalConnection).withTransaction(outer, async (ctx) => {
      const vendure = await orderOf(suite.app, ctx, order.orderId);
      const [line] = vendure.lines;
      vendure.state = 'Modifying';
      const input = {
        orderId: order.orderId,
        dryRun: false,
        adjustOrderLines: [{ orderLineId: String(line?.id), quantity: 1 }],
      };
      const result = await suite.app.get(OrderModifier).modifyOrder(ctx, input, vendure);
      errorCode = isGraphQlErrorResult(result) ? result.errorCode : undefined;
      throw rollback;
    });

    // Assert
    await expect(run).rejects.toBe(rollback);
    expect(errorCode).toBe('REFUND_PAYMENT_ID_MISSING_ERROR');
  });
});
