import {
  Allocation,
  Cancellation,
  Fulfillment,
  FulfillmentLine,
  type ID,
  Order,
  type OrderLine,
  Payment,
  ProductVariant,
  Release,
  type RequestContext,
  Sale,
  type TransactionalConnection,
} from '@vendure/core';
import { In } from 'typeorm';

/*
 * The only raw reads and writes order-ops makes on Vendure's own order tables, each on one order already found within
 * the caller's reach and run on that order's store channel in the caller's transaction (ADR 0002 allowlist).
 */

/**
 * Takes the `pessimistic_write` lock on the Vendure `order` row for the rest of `ctx`'s transaction. Every order-ops
 * transition and every edit takes it first, before Vendure reads the order: `transitionToState` loads without a lock
 * and saves the whole order back, so a move racing an edit would otherwise write stale totals over it and release the
 * old quantities.
 */
export async function lockOrderRow(
  connection: TransactionalConnection,
  ctx: RequestContext,
  orderId: ID,
): Promise<void> {
  await connection
    .getRepository(ctx, Order)
    .createQueryBuilder('o')
    .select('o.id')
    .setLock('pessimistic_write')
    .where('o.id = :orderId', { orderId })
    .getOne();
}

/**
 * The units a line holds allocated: its allocations less its releases (placement may have short-allocated) and less
 * its sales, which are negative. Opening a fulfilment sells the units, and cancelling it allocates them a second time,
 * so without the sales a released line would count twice.
 */
export async function allocatedUnitsOf(
  connection: TransactionalConnection,
  ctx: RequestContext,
  line: OrderLine,
): Promise<number> {
  const where = { orderLine: { id: line.id } };
  const allocated = await connection.getRepository(ctx, Allocation).sum('quantity', where);
  const released = await connection.getRepository(ctx, Release).sum('quantity', where);
  const sold = await connection.getRepository(ctx, Sale).sum('quantity', where);
  return (allocated ?? 0) - (released ?? 0) + (sold ?? 0);
}

export const variantOf = (
  connection: TransactionalConnection,
  ctx: RequestContext,
  variantId: ID,
): Promise<ProductVariant> =>
  connection.getRepository(ctx, ProductVariant).findOneOrFail({ where: { id: variantId }, loadEagerRelations: false });

export async function soldUnitsOf(
  connection: TransactionalConnection,
  ctx: RequestContext,
  orderLineId: ID,
): Promise<number> {
  const where = { orderLine: { id: orderLineId } };
  const sales = (await connection.getRepository(ctx, Sale).sum('quantity', where)) ?? 0;
  const cancellations = (await connection.getRepository(ctx, Cancellation).sum('quantity', where)) ?? 0;
  return -sales - cancellations;
}

const LIVE_FULFILMENT_STATES = ['Pending', 'Shipped', 'Delivered'] as const;

export async function unitsOnLiveFulfilmentsOf(
  connection: TransactionalConnection,
  ctx: RequestContext,
  orderLineId: ID,
): Promise<number> {
  const lines = await connection
    .getRepository(ctx, FulfillmentLine)
    .find({ where: { orderLineId, fulfillment: { state: In([...LIVE_FULFILMENT_STATES]) } } });
  return lines.reduce((units, { quantity }) => units + quantity, 0);
}

/** Sets a COD payment's amount: no money moved yet, so the claim follows the edited total. */
export async function setPaymentAmount(
  connection: TransactionalConnection,
  ctx: RequestContext,
  paymentId: ID,
  amount: number,
): Promise<void> {
  await connection.getRepository(ctx, Payment).update(paymentId, { amount });
}

/** Sets an open fulfilment's tracking code: Vendure takes one only when it creates the fulfilment. */
export async function setTrackingCode(
  connection: TransactionalConnection,
  ctx: RequestContext,
  fulfilmentId: ID,
  trackingCode: string,
): Promise<void> {
  await connection.getRepository(ctx, Fulfillment).update(fulfilmentId, { trackingCode });
}

/**
 * Sets a Delivered fulfilment back to Shipped, which no move of Vendure's does: its Confirmed order can then ship and be
 * delivered through every check and record of the process (#636). No stock moves with it.
 */
export async function reopenAsShipped(
  connection: TransactionalConnection,
  ctx: RequestContext,
  fulfilmentId: ID,
): Promise<void> {
  const delivered = { id: fulfilmentId, state: 'Delivered' } as const;
  await connection.getRepository(ctx, Fulfillment).update(delivered, { state: 'Shipped' });
}
