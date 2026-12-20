import {
  Allocation,
  type ID,
  Order,
  type OrderLine,
  Payment,
  Release,
  type RequestContext,
  type TransactionalConnection,
} from '@vendure/core';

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

/** The units a line holds allocated: its allocations less its releases (placement may have short-allocated). */
export async function allocatedUnitsOf(
  connection: TransactionalConnection,
  ctx: RequestContext,
  line: OrderLine,
): Promise<number> {
  const where = { orderLine: { id: line.id } };
  const allocated = await connection.getRepository(ctx, Allocation).sum('quantity', where);
  const released = await connection.getRepository(ctx, Release).sum('quantity', where);
  return (allocated ?? 0) - (released ?? 0);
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
