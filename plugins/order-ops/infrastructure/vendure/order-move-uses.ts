import {
  asOperationContext,
  OfferUsageService,
  type OrderUsage,
  orderUsageOf,
  type StoreScope,
} from '@cod/plugin-offers';
import { CodOrderReader } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId, toStoreId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Logger, type Order, type RequestContext } from '@vendure/core';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderMoveRefusedError } from '../../domain/errors';
import type { StockEffect } from '../../domain/order-moves';
import { ORDER_OPS_SIGNALS, type OrderMoveSignals } from '../../domain/ports/order-signals.port';
import { OrderMoveRecorder } from './order-move-recorder';

const LOG_CONTEXT = 'OrderMoveUses';

interface HeldUses {
  readonly onStore: ReturnType<typeof asOperationContext>;
  readonly scope: StoreScope;
  readonly uses: OrderUsage;
}

/**
 * Moves a placed order's offer and code uses with its stock (D2447, D4900): a cancel that releases the units gives the
 * uses of the order's stored `appliedOffers` back, a restore that allocates them takes the uses again, in the move's
 * own transaction on the order's store channel. The recorder refuses a move whose row already left `from`, so each
 * real move counts once.
 */
@Injectable()
export class OrderMoveUses {
  constructor(
    private readonly recorder: OrderMoveRecorder,
    private readonly reader: CodOrderReader,
    private readonly usage: OfferUsageService,
    @Inject(ORDER_OPS_SIGNALS) private readonly signals: Pick<OrderMoveSignals, 'usesMoved'>,
  ) {}

  /** Takes the counters {@link move} writes, before the stock. */
  async lock(ctx: RequestContext, order: Order): Promise<void> {
    const held = await this.heldBy(ctx, order);
    if (held !== null) await this.usage.lockOrderCounters(held.onStore, held.scope, held.uses);
  }

  /**
   * Gives back (`release`) or takes again (`allocate`) the uses `order` holds; an order without offers, or on no
   * store's channel, has none to move.
   *
   * A code deleted since the cancel is skipped and logged (D4907): no limit can be checked on a row that is gone.
   *
   * @throws {OrderMoveRefusedError} `RESTORE_OFFER_LIMIT` when a restore finds an offer or code at its limit.
   */
  async move(ctx: RequestContext, order: Order, effect: StockEffect): Promise<void> {
    if (effect === 'none') return;
    const held = await this.heldBy(ctx, order);
    if (held === null) return;
    const { onStore, scope, uses } = held;
    if (effect === 'release') {
      await this.usage.releaseOrderUses(onStore, scope, uses);
      this.signals.usesMoved('released', uses.offerIds.length, uses.codes.length);
      return;
    }
    const { refusedOfferIds, refusedCodes, missingCodes } = await this.usage.recordOrderUses(onStore, scope, uses);
    if (refusedOfferIds.length > 0 || refusedCodes.length > missingCodes.length) {
      throw new OrderMoveRefusedError(C.RESTORE_OFFER_LIMIT);
    }
    if (missingCodes.length > 0) {
      const line = { event: 'order_ops.restore.code_missing', orderId: String(order.id), codes: missingCodes.length };
      Logger.warn(JSON.stringify(line), LOG_CONTEXT);
    }
    this.signals.usesMoved('retaken', uses.offerIds.length, uses.codes.length - missingCodes.length);
  }

  private async heldBy(ctx: RequestContext, order: Order): Promise<HeldUses | null> {
    const store = await this.recorder.storeOf(ctx, order);
    if (store === null) return null;
    const scope = { businessId: toBusinessId(store.scope.businessId), storeId: toStoreId(store.scope.storeId) };
    const tenant = new RequestTenantScope(ctx, scope.businessId);
    const codOrderId = await this.reader.idOfOrder(tenant, String(order.id));
    const row = codOrderId === null ? null : await this.reader.findForEdit(tenant, codOrderId);
    if (row === null || row.appliedOffers.length === 0) return null;
    const onStore = asOperationContext(ctx.copy(store.channel));
    return { onStore, scope, uses: orderUsageOf(row.appliedOffers, row.buyerOrdersBefore) };
  }
}
