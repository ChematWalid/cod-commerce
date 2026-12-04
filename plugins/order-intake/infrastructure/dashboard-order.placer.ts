import { type Quote, toBusinessId, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { IntakeTransaction, type PlacementOutcome, snapshotOfferIds } from '../application/intake-transaction';
import { DASHBOARD_INTAKE_CHANNEL } from '../domain/constants';
import { type DashboardOrder, dashboardDraftOf, dashboardQuoteRequestOf } from '../domain/dashboard-order';
import { DashboardOrderRefusedError, OrderBuildRefusedError } from '../domain/errors';
import type { IntakeScope, VerifiedQuoteToken } from '../domain/intake';
import { asOperationContext, type OperationContext } from '../domain/ports/operation-context.port';
import type { ReadModelScope } from '../domain/rows';
import { TypeOrmCodOrderStore } from './cod-order.writer';
import { OffersIntakePricing } from './offers-pricing.adapter';

/** A merchant's placed order: its public `cod_order` id and its number. */
export interface DashboardPlacedOrder {
  readonly id: string;
  readonly orderNumber: string;
}

/** The store a merchant's order is for, as the intake's ports take it. */
const intakeScopeOf = ({ businessId, storeId }: ReadModelScope): IntakeScope => ({
  businessId: toBusinessId(businessId),
  storeId: toStoreId(storeId),
});

/** Whether a fresh quote can be ordered: every line available, a token issued, and the delivery priced. */
function orderableToken(quote: Quote): string {
  if (!quote.available || quote.unavailableVariantIds.length > 0 || quote.quoteToken === null) {
    throw new DashboardOrderRefusedError('out_of_stock');
  }
  if (!quote.delivery.resolved) throw new DashboardOrderRefusedError('delivery_unavailable');
  return quote.quoteToken;
}

/**
 * Places an order a merchant enters (D4100, D4110): a duplicate now, P4.S3's manual create next. The order is priced by
 * the server at today's prices on the dashboard channel with the buyer's history, and placed through the intake
 * transaction with no quote hash: no claim, but the buyer lock and history re-check, the offers' uses, the stock, the
 * number, the `cod_order` row, the pending count and `order.placed` as for a buyer's order. No Turnstile, rate limit or
 * hold: staff placed it. `ctx` is on the store's channel; it may carry the caller's transaction, which this joins.
 *
 * shortcut: no idempotency key, so a double POST places two orders; add one when P4.S3 lands the create form.
 */
@Injectable()
export class DashboardOrderPlacer {
  constructor(
    private readonly pricing: OffersIntakePricing,
    private readonly orders: TypeOrmCodOrderStore,
    private readonly placement: IntakeTransaction,
  ) {}

  /** The quote of `order` in `scope` at today's prices, as {@link place} would place it. */
  quote(ctx: RequestContext, store: ReadModelScope, order: DashboardOrder): Promise<Quote> {
    return this.pricing.quote(asOperationContext(ctx), intakeScopeOf(store), dashboardQuoteRequestOf(order), 'read');
  }

  /**
   * Places `order` at the total {@link quote} gives now; any price or total a client sent is never read.
   *
   * @throws {DashboardOrderRefusedError} when a line is unavailable or short of stock, the delivery is not priced, or
   * the buyer's history changed while it was priced.
   */
  async place(ctx: RequestContext, store: ReadModelScope, order: DashboardOrder): Promise<DashboardPlacedOrder> {
    const [op, scope] = [asOperationContext(ctx), intakeScopeOf(store)];
    // Read before pricing, so an order of the buyer that lands meanwhile fails the transaction's re-check (D3405).
    const before = await this.orders.buyerSnapshot(op, scope, order.client.phone, []);
    const quote = await this.quote(ctx, store, order);
    const token = this.tokenOf(scope, order, orderableToken(quote));
    const uses = await this.orders.buyerSnapshot(op, scope, order.client.phone, snapshotOfferIds(token));
    const outcome = await this.placed(op, scope, {
      token,
      order,
      overweightFee: quote.delivery.overweightFee,
      pricedWith: { orderCount: before.orderCount, uses: uses.uses },
    });
    if (outcome.kind === 'race_lost') throw new DashboardOrderRefusedError('race_lost');
    if (outcome.kind === 'claimed') throw new Error('A merchant order claims no quote token');
    return { id: outcome.codOrderId, orderNumber: outcome.orderNumber };
  }

  /** The signed token of the server's own quote, read back as the intake reads a buyer's (ADR 0004). */
  private tokenOf(scope: IntakeScope, order: DashboardOrder, token: string): VerifiedQuoteToken {
    const verdict = this.pricing.verifySignature({ scope, token, request: dashboardQuoteRequestOf(order) });
    if (!verdict.ok) throw new Error('The server could not read back its own quote token');
    return verdict.token;
  }

  private async placed(op: OperationContext, scope: IntakeScope, priced: Priced): Promise<PlacementOutcome> {
    try {
      return await this.placement.place(op, {
        scope,
        quoteHash: null,
        token: priced.token,
        draft: dashboardDraftOf(priced.order, priced.overweightFee),
        channel: DASHBOARD_INTAKE_CHANNEL,
        signals: [],
        pricedWith: priced.pricedWith,
        receivedAt: new Date(),
      });
    } catch (error: unknown) {
      if (error instanceof OrderBuildRefusedError && error.stockShortfall) {
        throw new DashboardOrderRefusedError('out_of_stock');
      }
      throw error;
    }
  }
}

/** What one placement is priced with. */
interface Priced {
  readonly token: VerifiedQuoteToken;
  readonly order: DashboardOrder;
  readonly overweightFee: number;
  readonly pricedWith: { readonly orderCount: number; readonly uses: ReadonlyMap<string, number> };
}
