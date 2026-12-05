import {
  asOperationContext as asOffersContext,
  type PricedOrderChange,
  PricingService,
  type StoreScope,
} from '@cod/plugin-offers';
import type { QuoteRequestInput } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import {
  Order,
  type OrderLine,
  OrderModifier,
  OrderService,
  Payment,
  ProductVariantService,
  type RequestContext,
  StockLevelService,
  StockMovementService,
  TransactionalConnection,
} from '@vendure/core';
import { storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';

/*
 * The Task 4 spike's edit (D4302, path (b)): a guarded direct edit of a placed COD order through Vendure's public
 * services, in one transaction, without the `Modifying` state. It is the recipe Task 5's `vendure-order-editor.ts`
 * implements behind its port; it lives in the test so the spike ships no production code.
 */

/** A variant's wanted quantity after the edit; a variant absent from the order gets a new line. */
export type WantedQuantities = Readonly<Record<string, number>>;

/** The edit refused: a variant lacks the added units (nothing was written). */
export class SpikeOutOfStockError extends Error {}

/** What one edit saw and wrote. */
export interface SpikeEditResult {
  readonly change: PricedOrderChange;
  readonly order: Order;
}

const cartOf = (lines: readonly OrderLine[]) =>
  lines
    .filter((line) => line.quantity > 0)
    .map((line) => ({ variantId: String(line.productVariantId), quantity: line.quantity }));

/** Takes the order row lock, so a second edit of the same order waits and then reads the first one's result. */
async function lockOrder(app: INestApplication, ctx: RequestContext, orderId: string): Promise<Order> {
  await app
    .get(TransactionalConnection)
    .getRepository(ctx, Order)
    .createQueryBuilder('o')
    .setLock('pessimistic_write')
    .where('o.id = :orderId', { orderId })
    .getOne();
  const order = await app.get(OrderService).findOne(ctx, orderId);
  if (order === undefined) throw new Error(`order ${orderId} is missing`);
  return order;
}

/** Refuses before any write when a variant cannot give the units the edit adds (stock rows locked until commit). */
async function assertAddedUnits(app: INestApplication, ctx: RequestContext, added: ReadonlyMap<string, number>) {
  await app.get(StockLevelService).lockStockLevelsForVariants(ctx, [...added.keys()]);
  for (const [variantId, units] of added) {
    const variant = await app.get(ProductVariantService).findOne(ctx, variantId);
    if (variant === undefined) throw new Error(`variant ${variantId} is missing`);
    const saleable = await app
      .get(ProductVariantService)
      .getSaleableStockLevel(ctx, variant, { lockStockLevels: true });
    if (saleable < units) throw new SpikeOutOfStockError(`variant ${variantId} has ${String(saleable)} left`);
  }
}

/** Sets each line's quantity and quoted unit price, and moves exactly the stock delta (allocate up, release down). */
// eslint-disable-next-line max-params -- spike helper
async function applyLines(
  app: INestApplication,
  ctx: RequestContext,
  order: Order,
  change: PricedOrderChange,
  wanted: WantedQuantities,
) {
  const stock = app.get(StockMovementService);
  const changed: OrderLine[] = [];
  for (const field of change.orderFields.lines) {
    const line = order.lines.find((candidate) => String(candidate.productVariantId) === field.variantId);
    if (line === undefined) throw new Error(`no line for variant ${field.variantId}`);
    const quantity = wanted[field.variantId] ?? 0;
    const delta = quantity - line.quantity;
    if (delta > 0) await stock.createAllocationsForOrderLines(ctx, [{ orderLineId: line.id, quantity: delta }]);
    if (delta < 0) await stock.createReleasesForOrderLines(ctx, [{ orderLineId: line.id, quantity: -delta }]);
    line.quantity = quantity;
    // An order-level discount's share is divided by max(orderPlacedQuantity, quantity): a lowered line keeps the old basis.
    line.orderPlacedQuantity = quantity;
    line.customFields.quotedUnitPrice = field.quotedUnitPrice;
    changed.push(line);
  }
  return changed;
}

/**
 * Edits `orderId` in `store` to `wanted` quantities at the engine's price, in one transaction: lock → reprice → stock
 * check → order fields → lines and stock → Vendure's own recalculation → total check → COD payment amount.
 */
export async function spikeEdit(
  app: INestApplication,
  store: StoreFixture,
  scope: StoreScope,
  edit: { readonly orderId: string; readonly base: QuoteRequestInput; readonly wanted: WantedQuantities },
): Promise<SpikeEditResult> {
  const outer = await storeContext(app, store, 'admin');
  return app.get(TransactionalConnection).withTransaction(outer, async (ctx) => {
    const orders = app.get(OrderService);
    let order = await lockOrder(app, ctx, edit.orderId);
    const current = cartOf(order.lines);
    const next = Object.entries(edit.wanted).map(([variantId, quantity]) => ({ variantId, quantity }));
    const change = await app.get(PricingService).repriceOrderForScope(asOffersContext(ctx), scope, {
      current: { ...edit.base, lines: current },
      next: { ...edit.base, lines: next },
      storedTotal: order.totalWithTax,
      orderUsage: { offerIds: [], codes: [] },
    });
    if (!change.available) throw new Error(`unavailable: ${change.unavailableVariantIds.join(',')}`);
    const held = new Map(current.map((line) => [line.variantId, line.quantity]));
    const added = new Map(
      next
        .filter((line) => line.quantity > (held.get(line.variantId) ?? 0))
        .map((line) => [line.variantId, line.quantity - (held.get(line.variantId) ?? 0)]),
    );
    await assertAddedUnits(app, ctx, added);
    const { quotedShipping, quoteDiscounts } = change.orderFields;
    await orders.updateCustomFields(ctx, edit.orderId, {
      quotedShipping,
      quoteDiscounts: quoteDiscounts === '[]' ? null : quoteDiscounts,
    });
    order = await lockOrder(app, ctx, edit.orderId);
    for (const { variantId } of next.filter((line) => !held.has(line.variantId))) {
      await app.get(OrderModifier).getOrCreateOrderLine(ctx, order, variantId, {});
    }
    const changed = await applyLines(app, ctx, order, change, edit.wanted);
    const priced = await orders.applyPriceAdjustments(ctx, order, changed);
    if (priced.totalWithTax !== change.after.total) {
      throw new Error(`total ${String(priced.totalWithTax)} is not the engine's ${String(change.after.total)}`);
    }
    for (const payment of await orders.getOrderPayments(ctx, edit.orderId)) {
      await app
        .get(TransactionalConnection)
        .getRepository(ctx, Payment)
        .update(payment.id, { amount: priced.totalWithTax });
    }
    return { change, order: priced };
  });
}
