import { type CartRefusal, cartRefusalOf, type LineProblem, type Quote, toBusinessId, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { IntakeTransaction, type PlacementOutcome, snapshotOfferIds } from '../application/intake-transaction';
import { DASHBOARD_INTAKE_CHANNEL, STORE_SETUP_REFUSAL_STEPS } from '../domain/constants';
import { type DashboardOrder, dashboardDraftOf, dashboardQuoteRequestOf } from '../domain/dashboard-order';
import {
  type DashboardOrderRefusal,
  DashboardOrderRefusedError,
  IntakeDraftInvalidError,
  IntakeStoreUnavailableError,
  OrderBuildRefusedError,
} from '../domain/errors';
import type { IntakeScope, VerifiedQuoteToken } from '../domain/intake';
import { asOperationContext } from '../domain/ports/operation-context.port';
import type { ReadModelScope } from '../domain/rows';
import { TypeOrmCodOrderStore } from './cod-order.writer';
import { OffersIntakePricing } from './offers-pricing.adapter';

/** A merchant's placed order: its public `cod_order` id, its number and the total it was placed at (whole DZD). */
export interface DashboardPlacedOrder {
  readonly id: string;
  readonly orderNumber: string;
  readonly total: number;
}

/** The store a merchant's order is for, as the intake's ports take it. */
const intakeScopeOf = ({ businessId, storeId }: ReadModelScope): IntakeScope => ({
  businessId: toBusinessId(businessId),
  storeId: toStoreId(storeId),
});

const REFUSAL_OF_CART: Readonly<Record<CartRefusal, DashboardOrderRefusal>> = {
  unavailable: 'out_of_stock',
  pack: 'pack_refused',
  'too-many-units': 'too_many_units',
  'too-many-products': 'too_many_products',
};

const cartRefused = (lineProblems: readonly LineProblem[]): DashboardOrderRefusedError =>
  new DashboardOrderRefusedError(REFUSAL_OF_CART[cartRefusalOf(lineProblems)], lineProblems);

/** Whether a fresh quote can be ordered: every line available, a token issued, and the delivery priced. */
function orderableToken(quote: Quote): string {
  if (!quote.available || quote.quoteToken === null) {
    throw cartRefused(quote.lineProblems);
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

  /**
   * The quote of `order` in `scope` at today's prices, as {@link place} would place it.
   *
   * @throws {DashboardOrderRefusedError} `store_unavailable` for an archived store, `invalid` for details today's rules
   * refuse (an old order's buyer, D4123).
   */
  quote(ctx: RequestContext, store: ReadModelScope, order: DashboardOrder): Promise<Quote> {
    return this.quoteFor('staff', ctx, store, order);
  }

  private async quoteFor(
    mode: 'staff' | 'staff_order',
    ctx: RequestContext,
    store: ReadModelScope,
    order: DashboardOrder,
  ): Promise<Quote> {
    const request = dashboardQuoteRequestOf(order);
    try {
      return await this.pricing.quote(asOperationContext(ctx), intakeScopeOf(store), request, mode);
    } catch (error: unknown) {
      if (error instanceof IntakeStoreUnavailableError) throw new DashboardOrderRefusedError('store_unavailable');
      if (error instanceof IntakeDraftInvalidError) throw new DashboardOrderRefusedError('invalid');
      throw error;
    }
  }

  /**
   * Places `order` at the total {@link quote} gives now; any price or total a client sent is never read.
   *
   * The caller must authorize `store` (the action's permission on it, D4117); the scope comes from an order or store
   * the caller reached, never a store id taken from a request body. This placer checks nothing of the caller.
   *
   * @throws {DashboardOrderRefusedError} when a line is unavailable or short of stock, the delivery is not priced, or
   * the buyer's history changed while it was priced.
   */
  async place(ctx: RequestContext, store: ReadModelScope, order: DashboardOrder): Promise<DashboardPlacedOrder> {
    const [op, scope] = [asOperationContext(ctx), intakeScopeOf(store)];
    // The buyer's orders and offer uses are read before the quote that is placed, as the storefront does (D3405): a
    // first quote names the offers to read, so a use or order that lands meanwhile fails the transaction's re-check.
    const offerIds = snapshotOfferIds((await this.priced(ctx, store, order)).token);
    const pricedWith = await this.orders.buyerSnapshot(op, scope, order.client.phone, offerIds);
    const { quote, token } = await this.priced(ctx, store, order);
    const outcome = await this.placed(ctx, store, {
      token,
      order,
      overweightFee: quote.delivery.overweightFee,
      pricedWith,
    });
    if (outcome.kind === 'race_lost') throw new DashboardOrderRefusedError('race_lost');
    if (outcome.kind === 'claimed') throw new Error('A merchant order claims no quote token');
    return { id: outcome.codOrderId, orderNumber: outcome.orderNumber, total: quote.total };
  }

  /** Today's quote of `order` and its signed token, read back as the intake reads a buyer's (ADR 0004). */
  private async priced(
    ctx: RequestContext,
    store: ReadModelScope,
    order: DashboardOrder,
  ): Promise<{ quote: Quote; token: VerifiedQuoteToken }> {
    const quote = await this.quoteFor('staff_order', ctx, store, order);
    const request = dashboardQuoteRequestOf(order);
    const verdict = this.pricing.verifySignature({
      scope: intakeScopeOf(store),
      token: orderableToken(quote),
      request,
    });
    if (!verdict.ok) throw new Error('The server could not read back its own quote token');
    return { quote, token: verdict.token };
  }

  private async placed(ctx: RequestContext, store: ReadModelScope, priced: Priced): Promise<PlacementOutcome> {
    const { carrierAccountId } = priced.order;
    try {
      return await this.placement.place(asOperationContext(ctx), {
        scope: intakeScopeOf(store),
        quoteHash: null,
        token: priced.token,
        draft: dashboardDraftOf(priced.order, priced.overweightFee),
        channel: DASHBOARD_INTAKE_CHANNEL,
        signals: [],
        pricedWith: priced.pricedWith,
        receivedAt: new Date(),
        ...(carrierAccountId === undefined ? {} : { carrierAccountId }),
      });
    } catch (error: unknown) {
      if (!(error instanceof OrderBuildRefusedError)) throw error;
      if (error.stockShortfall)
        throw cartRefused((await this.quoteFor('staff_order', ctx, store, priced.order)).lineProblems);
      if (STORE_SETUP_REFUSAL_STEPS.includes(error.step)) throw new DashboardOrderRefusedError('store_unavailable');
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
