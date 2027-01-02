import { type AcceptRisk, cartLineOf, inOrderLockOrder, type IntakeSignalFlag, type OrderChannel } from '@cod/shared';
import { type CodOrderSource, newCodOrderOf, type PlacedDraft } from '../domain/cod-order-record';
import { STOCK_REFUSAL_STEP, STOREFRONT_INTAKE_CHANNEL } from '../domain/constants';
import {
  HoldAlreadyHandledError,
  IntakeRaceLostError,
  OrderBuildRefusedError,
  QuoteClaimConflictError,
} from '../domain/errors';
import type { BuyerSnapshot, IntakeClaim, IntakeScope, VerifiedQuoteToken } from '../domain/intake';
import type { NewIntakeHold } from '../domain/intake-hold-record';
import { orderLinesOf } from '../domain/accepted-answer';
import { abandonedCaptureOfDraft } from '../domain/abandoned-rules';
import type { AbandonedConversionPort } from '../domain/ports/abandoned-checkout-store.port';
import type { CodOrderStore } from '../domain/ports/cod-order-store.port';
import type { IntakeHoldStore } from '../domain/ports/intake-hold-store.port';
import type {
  OfferUsagePort,
  OrderNumberPort,
  OrderPlacedPublisher,
  PackOrdersPort,
} from '../domain/ports/intake-effects.port';
import type { IntakeTransactionPort, IntakeTx } from '../domain/ports/intake-transaction.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { BuiltOrder } from '../domain/order-build';
import type { OrderableProductsPort } from '../domain/ports/orderable-products.port';
import type { OrderWriterPort } from '../domain/ports/order-writer.port';
import type { RowIdPort } from '../domain/ports/row-ids.port';
import type { StoreCarrierPort } from '../domain/ports/store-carrier.port';
import { goodsLinesOf, orderedUnitsOf, type PlacedLines, placedLinesOf } from '../domain/placed-lines';
import { serializeQuoteDiscounts } from '../domain/quote-discounts';
import { adoptsHold, sameBuyerSnapshot } from '../domain/replay';
import type { OrderGoodsWriter } from './order-goods.writer';

/** What the intake transaction writes through. */
export interface IntakeTransactionPorts {
  readonly transactions: IntakeTransactionPort;
  readonly orders: CodOrderStore;
  readonly holds: IntakeHoldStore;
  readonly writer: OrderWriterPort;
  readonly goods: OrderGoodsWriter;
  readonly ids: RowIdPort;
  readonly numbers: OrderNumberPort;
  readonly usage: OfferUsagePort;
  readonly events: OrderPlacedPublisher;
  readonly abandoned: AbandonedConversionPort;
  readonly carriers: StoreCarrierPort;
  readonly products: OrderableProductsPort;
  readonly packOrders: PackOrdersPort;
}

/** One verified, priced intake to place: the token, the draft, and the buyer history it was priced with. */
export interface Placement {
  readonly scope: IntakeScope;
  /** The submitted token's hash, which the order claims; null for a merchant's order, which claims none (D4110). */
  readonly quoteHash: string | null;
  readonly token: VerifiedQuoteToken;
  readonly draft: PlacedDraft;
  readonly channel: OrderChannel;
  readonly signals: readonly IntakeSignalFlag[];
  readonly pricedWith: BuyerSnapshot;
  readonly receivedAt: Date;
  /** The gate's suspicious flag (D4605), recorded on the order; a release carries none (D4603). */
  readonly risk?: AcceptRisk | undefined;
  /** The carrier account of the order it copies; without one the order takes its store's default. */
  readonly carrierAccountId?: string;
  /**
   * The hold this placement releases (D4507): deleted first, in the same transaction, and it must still be there, else
   * the placement throws {@link HoldAlreadyHandledError} and nothing is written.
   */
  readonly releasesHoldId?: string;
}

/** How a placement ended: placed, already claimed by a concurrent intake, or a lost buyer or usage race. */
export type PlacementOutcome =
  | { readonly kind: 'placed'; readonly codOrderId: string; readonly orderNumber: string }
  | { readonly kind: 'claimed'; readonly claim: IntakeClaim }
  | { readonly kind: 'race_lost' };

/** How writing a hold ended: held, or already claimed by a concurrent intake of the same token. */
export type HoldOutcome =
  { readonly kind: 'held'; readonly holdId: string } | { readonly kind: 'claimed'; readonly claim: IntakeClaim };

/** The claim a quote hash is looked up by: the signed store and the hash. */
interface ClaimKey {
  readonly scope: IntakeScope;
  readonly quoteHash: string;
}

/** The offers whose per-buyer uses the snapshot compares: those the token applied. */
export const snapshotOfferIds = (token: VerifiedQuoteToken): string[] => [
  ...new Set(token.applied.map((use) => use.offerId)),
];

/**
 * The intake transaction (D3405), in its fixed statement order: the quote-hash lock and claim re-check, the buyer lock
 * and history re-check, the Vendure order with the products of its packs, the offers' total uses, then the stock
 * allocation and the number, which hold the hottest row locks and so come last, then only inserts and narrow upserts.
 * Any refusal rolls it all back.
 */
export class IntakeTransaction {
  constructor(private readonly ports: IntakeTransactionPorts) {}

  async place(ctx: OperationContext, placement: Placement): Promise<PlacementOutcome> {
    try {
      const outcome = await this.ports.transactions.run(ctx, placement.scope, (tx) =>
        this.inTransaction(tx, placement),
      );
      const holdsPack = placement.draft.orderItems.some(({ contents }) => contents);
      if (outcome.kind === 'placed' && holdsPack) await this.ports.packOrders.placed(ctx, placement.channel);
      return outcome;
    } catch (error: unknown) {
      if (error instanceof IntakeRaceLostError) return { kind: 'race_lost' };
      const { scope, quoteHash } = placement;
      if (error instanceof QuoteClaimConflictError && quoteHash !== null) {
        return this.committedClaim(ctx, { scope, quoteHash }, error);
      }
      throw error;
    }
  }

  /**
   * Writes a held intake in its own short transaction (D3409, D3411), under the same quote-hash lock and claim re-check
   * as a placement, so a hold and an order can never both claim one token; a concurrent claim's answer wins. The
   * buyer's abandoned checkout goes on hold with it, so the merchant never sees a buyer told "received" as abandoned
   * (#342).
   */
  async hold(ctx: OperationContext, scope: IntakeScope, hold: NewIntakeHold): Promise<HoldOutcome> {
    try {
      return await this.ports.transactions.run(ctx, scope, async (tx): Promise<HoldOutcome> => {
        await tx.lockQuote(hold.quoteHash);
        const claim = await this.ports.orders.findClaim(tx.ctx, scope, hold.quoteHash);
        if (claim !== null) return { kind: 'claimed', claim };
        const holdId = await this.ports.holds.insert(tx.ctx, hold);
        await this.ports.abandoned.markOnHold(tx.ctx, scope, abandonedCaptureOfDraft(hold.draft), hold.createdAt);
        return { kind: 'held', holdId };
      });
    } catch (error: unknown) {
      if (error instanceof QuoteClaimConflictError)
        return this.committedClaim(ctx, { scope, quoteHash: hold.quoteHash }, error);
      throw error;
    }
  }

  /** After the unique index refused a second claim (the last guard, D3409): the claim that won, read once committed. */
  private async committedClaim(
    ctx: OperationContext,
    key: ClaimKey,
    conflict: QuoteClaimConflictError,
  ): Promise<{ readonly kind: 'claimed'; readonly claim: IntakeClaim }> {
    const claim = await this.ports.orders.findClaim(ctx, key.scope, key.quoteHash);
    if (claim === null) throw conflict;
    return { kind: 'claimed', claim };
  }

  private async inTransaction(tx: IntakeTx, placement: Placement): Promise<PlacementOutcome> {
    const released = placement.releasesHoldId;
    // Quote lock before the hold's row lock, the order a duplicate submit takes them in, so the two never deadlock.
    // A released hold always carries its token's hash; only a merchant's order has none (D4110).
    if (released !== undefined && placement.quoteHash !== null) await tx.lockQuote(placement.quoteHash);
    // The row lock queues a concurrent release or discard behind this one; it then deletes nothing (D4507).
    if (released !== undefined && !(await this.ports.holds.delete(tx.ctx, placement.scope, released)))
      throw new HoldAlreadyHandledError();
    const claim = await this.claimAndLockBuyer(tx, placement);
    // A release places under its hold's hash, deleted just above: a claim still there is another release's order.
    if (claim !== null && released !== undefined) throw new HoldAlreadyHandledError();
    if (claim !== null) return { kind: 'claimed', claim };
    const lines = placedLinesOf(placement.token, placement.draft.orderItems.map(cartLineOf), () =>
      this.ports.ids.next(),
    );
    await this.refuseLineProblems(tx.ctx, placement, lines);
    const carrierAccountId =
      placement.carrierAccountId ?? (await this.ports.carriers.defaultOf(tx.ctx, placement.scope));
    const built = await this.buildOrder(tx.ctx, placement, lines);
    const orderNumber = await this.allocateAndNumber(tx.ctx, placement, built.orderId);
    const codOrderId = await this.record(tx.ctx, { ...placement, lines, carrierAccountId }, built, orderNumber);
    return { kind: 'placed', codOrderId, orderNumber };
  }

  /**
   * The quote lock and claim re-check, then the buyer lock and history re-check (D3405, D3409). A merchant's order
   * claims no token, so it skips the quote lock (D4110).
   */
  private async claimAndLockBuyer(tx: IntakeTx, placement: Placement): Promise<IntakeClaim | null> {
    const { scope, draft, token, quoteHash } = placement;
    const claim = quoteHash === null ? null : await this.standingClaim(tx, { ...placement, quoteHash });
    if (claim !== null) return claim;
    const phone = draft.orderClient.phone;
    await tx.lockBuyer(phone);
    const now = await this.ports.orders.buyerSnapshot(tx.ctx, scope, phone, snapshotOfferIds(token));
    if (!sameBuyerSnapshot(now, placement.pricedWith)) throw new IntakeRaceLostError('buyer');
    return null;
  }

  /**
   * Under the quote lock, the claim that keeps this placement from placing, or null. A hold its own duplicate wrote is
   * deleted and the placement goes on in the same transaction (D3450); any other claim stands, and so does a hold a
   * concurrent release or discard deleted first (D4507), so a token never places a second order.
   */
  private async standingClaim(tx: IntakeTx, placement: Placement & ClaimKey): Promise<IntakeClaim | null> {
    const { scope, quoteHash, draft, receivedAt } = placement;
    await tx.lockQuote(quoteHash);
    const claim = await this.ports.orders.findClaim(tx.ctx, scope, quoteHash);
    if (claim === null || draft.deviceId === null || !adoptsHold(claim, draft.deviceId, receivedAt)) return claim;
    return (await this.ports.holds.delete(tx.ctx, scope, claim.id)) ? null : claim;
  }

  private async refuseLineProblems(ctx: OperationContext, placement: Placement, lines: PlacedLines): Promise<void> {
    const { scope, channel, releasesHoldId } = placement;
    if (channel !== STOREFRONT_INTAKE_CHANNEL || releasesHoldId !== undefined) return;
    const [problem] = await this.ports.products.problemsOf(ctx, scope, orderedUnitsOf(lines));
    if (problem === undefined) return;
    throw new OrderBuildRefusedError(STOCK_REFUSAL_STEP, `variant ${problem.variantId} is ${problem.reason}`);
  }

  /** The guest customer and the Vendure order at the token's prices, in `ArrangingPayment` (ADR 0004). */
  private async buildOrder(
    ctx: OperationContext,
    { scope, draft, token, channel }: Placement,
    lines: PlacedLines,
  ): Promise<BuiltOrder> {
    const { orderClient } = draft;
    const recipient = {
      name: orderClient.name,
      phoneE164: orderClient.phone,
      provinceCode: orderClient.provinceCode,
      townOns: orderClient.townOns,
      ...(orderClient.address === undefined ? {} : { address: orderClient.address }),
    };
    const customerId = await this.ports.writer.ensureGuest(ctx, scope.businessId, recipient);
    const orderId = await this.ports.writer.openOrder(ctx, orderLinesOf(token));
    await this.ports.goods.write(ctx, { scope, orderId, lines: goodsLinesOf(lines), recorded: [] }, this.ports.writer);
    return this.ports.writer.arrangeOrder(ctx, orderId, {
      ...{ customerId, recipient },
      ...(orderClient.note === undefined ? {} : { note: orderClient.note }),
      shipping: token.shipping,
      quoteDiscounts: serializeQuoteDiscounts(token.discounts),
      total: token.total,
      channel,
    });
  }

  /**
   * The offers' total uses, then the stock allocation in the shared lock order (D4967), `Pending` and the number: the
   * last lock-taking statements. The new order's own row is not locked: no other transaction sees it yet.
   */
  private async allocateAndNumber(ctx: OperationContext, placement: Placement, orderId: string): Promise<string> {
    const { scope, token, pricedWith } = placement;
    const uses = { applied: token.applied, buyerOrdersBefore: pricedWith.orderCount };
    await inOrderLockOrder({
      counters: async () => {
        if (!(await this.ports.usage.recordOrderUses(ctx, scope, uses))) throw new IntakeRaceLostError('usage');
      },
      stock: () => this.ports.writer.addCodPayment(ctx, orderId),
    });
    await this.ports.writer.transitionPending(ctx, orderId);
    const orderNumber = await this.ports.numbers.next(ctx, scope.businessId);
    await this.ports.writer.setOrderNumber(ctx, orderId, orderNumber);
    return orderNumber;
  }

  /**
   * The read model, the store's pending count, the buyer's abandoned checkout marked converted (D3422; a merchant's
   * order has no device to match it by) and the `order.placed` event: inserts and narrow single-row writes only.
   */
  private async record(
    ctx: OperationContext,
    placement: Omit<Placement, 'carrierAccountId'> & Pick<CodOrderSource, 'lines' | 'carrierAccountId'>,
    { orderId, productIds, productNames }: BuiltOrder,
    orderNumber: string,
  ): Promise<string> {
    const { scope, token, quoteHash } = placement;
    const order = newCodOrderOf({
      ...placement,
      orderId,
      productIds,
      productNames,
      orderNumber,
      buyerOrdersBefore: placement.pricedWith.orderCount,
    });
    const codOrderId = await this.ports.orders.insertOrder(ctx, order);
    await this.ports.orders.bumpCounter(ctx, scope, order.order.status);
    const { deviceId, orderClient } = placement.draft;
    if (deviceId !== null) {
      const conversion = { deviceId, phoneE164: orderClient.phone, codOrderId, at: placement.receivedAt };
      await this.ports.abandoned.markConverted(ctx, scope, conversion);
    }
    const payload = {
      orderId,
      orderNumber,
      storeId: scope.storeId,
      total: token.total,
      itemCount: order.order.itemCount,
      channel: placement.channel,
      quoteHash,
    };
    await this.ports.events.add(ctx, scope, { codOrderId, payload });
    return codOrderId;
  }
}
