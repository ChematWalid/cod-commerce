import {
  asOperationContext as asOffersContext,
  type PricedOrderChange,
  PricingService,
  type StoreScope,
} from '@cod/plugin-offers';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import type { QuoteRequestInput } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import { type Order, type OrderLine, OrderService, TransactionalConnection } from '@vendure/core';
import { storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { itemsOf } from '../../domain/edit/cart';
import { VendureOrderEditor } from '../../infrastructure/edit/vendure-order-editor';

/*
 * The Task 4 spike's edit (D4302, path (b)), now driven through the production `VendureOrderEditor` (Task 5): lock,
 * re-price, then the editor's stock check, order fields, lines, recalculation, total check and COD payment amount.
 */

/** A variant's wanted quantity after the edit; a variant absent from the order gets a new line. */
export type WantedQuantities = Readonly<Record<string, number>>;

/** What one edit saw and wrote. */
export interface SpikeEditResult {
  readonly change: PricedOrderChange;
  readonly order: Order;
}

const cartOf = (lines: readonly OrderLine[]) =>
  lines
    .filter((line) => line.quantity > 0)
    .map((line) => ({ variantId: String(line.productVariantId), quantity: line.quantity }));

/** Edits `orderId` in `store` to `wanted` quantities at the engine's price, in one transaction. */
export async function spikeEdit(
  app: INestApplication,
  store: StoreFixture,
  scope: StoreScope,
  edit: { readonly orderId: string; readonly base: QuoteRequestInput; readonly wanted: WantedQuantities },
): Promise<SpikeEditResult> {
  const outer = await storeContext(app, store, 'admin');
  return app.get(TransactionalConnection).withTransaction(outer, async (ctx) => {
    const tenant = new RequestTenantScope(ctx, scope.businessId);
    const editor = app.get(VendureOrderEditor);
    await editor.lock(tenant, store.id, edit.orderId, true);
    const order = await app.get(OrderService).findOne(ctx, edit.orderId);
    if (order === undefined) throw new Error(`order ${edit.orderId} is missing`);
    const next = Object.entries(edit.wanted).map(([variantId, quantity]) => ({ variantId, quantity }));
    const change = await app.get(PricingService).repriceOrderForScope(asOffersContext(ctx), scope, {
      current: { ...edit.base, lines: cartOf(order.lines) },
      next: { ...edit.base, lines: next },
      storedTotal: order.totalWithTax,
      orderUsage: { offerIds: [], codes: [] },
    });
    if (!change.available) throw new Error(`unavailable: ${change.unavailableVariantIds.join(',')}`);
    const { quotedShipping, quoteDiscounts } = change.orderFields;
    const lines = itemsOf(
      change.after.lines,
      next.map((line) => ({ ...line, contents: null })),
    );
    await editor.apply(tenant, store.id, edit.orderId, {
      lines,
      packs: null,
      quotedShipping,
      quoteDiscounts,
      expectedTotal: change.after.total,
    });
    const edited = await app.get(OrderService).findOne(ctx, edit.orderId);
    if (edited === undefined) throw new Error(`order ${edit.orderId} is missing`);
    return { change, order: edited };
  });
}
