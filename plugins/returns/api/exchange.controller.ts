import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  type ExchangeAmounts,
  exchangeOrderBodySchema,
  exchangeQuoteBodySchema,
  IDEMPOTENCY_KEY_HEADER,
  idempotencyKeySchema,
  ORDER_PLACEMENT_CODES,
  processReturnBodySchema,
  RETURN_ERROR_CODES as C,
  RETURN_ROUTES as R,
} from '@cod/shared';
import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { ExchangeReturnService } from '../application/exchange-return.service';
import { type ExchangePrefill, ExchangeService } from '../application/exchange.service';
import type { ProcessedReturnView } from '../application/process-return.service';
import { ReturnRefusalError } from '../domain/errors';
import type { NewOrderTotals, PlacedExchange } from '../domain/ports/exchanges.port';
import { ReturnsRestErrorFilter } from './error-mapping';
import { RETURNS_PERMISSIONS as P } from './permissions';
import { idOf } from './return-id';

/**
 * Exchanging the goods of a delivered order (D5307 to D5312). The guard asks `orders.create` on the active store; the
 * order's own store needs it, `orders.returns.create` and `orders.view` (D5308), and an order out of reach reads as not
 * found. `id` is an order's public id.
 */
@Controller()
@RequireJson()
@UseFilters(ReturnsRestErrorFilter)
export class ExchangeController {
  constructor(
    private readonly exchanges: ExchangeService<RequestContext>,
    private readonly returns: ExchangeReturnService<RequestContext>,
  ) {}

  /** `{eligible: false, reason}`, or the new order's form and the lines that can come back; writes nothing. */
  @Get(R.exchangePrefill)
  @requirePermission(P.createOrder)
  prefill(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<ExchangePrefill> {
    return this.exchanges.prefill(ctx, idOf(id));
  }

  /** `{orderClient, orderItems, returned: [{itemId, quantity}]}` priced: totals, credit, collect and owed; writes nothing. */
  @Post(R.exchangeQuote)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.createOrder)
  quote(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<NewOrderTotals & ExchangeAmounts> {
    const orderId = idOf(id);
    const parsed = exchangeQuoteBodySchema.safeParse(body);
    if (!parsed.success) throw new ReturnRefusalError(C.INVALID_INPUT);
    return this.exchanges.quote(ctx, orderId, parsed.data);
  }

  /**
   * The quoted body with its `total` and `credit`: places the exchange once per `Idempotency-Key`; 201 with the new
   * order. 409 `returns.exchange-<reason>`, or `order-total-changed` when either amount moved since the quote.
   */
  @Post(R.exchange)
  @requirePermission(P.createOrder)
  place(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
  ): Promise<PlacedExchange> {
    const orderId = idOf(id);
    const parsed = exchangeOrderBodySchema.safeParse(body);
    if (!parsed.success) throw new ReturnRefusalError(C.INVALID_INPUT);
    const parsedKey = idempotencyKeySchema.safeParse(key);
    if (!parsedKey.success) throw new ReturnRefusalError(ORDER_PLACEMENT_CODES.KEY_REQUIRED);
    return this.exchanges.place(ctx, orderId, parsed.data, parsedKey.data);
  }

  /** Processes the return of the exchange order `id`, with the body of `/orders/returns/process/:id`. */
  @Post(R.exchangeReturn)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.process)
  processReturn(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ProcessedReturnView> {
    const orderId = idOf(id);
    const parsed = processReturnBodySchema.safeParse(body);
    if (!parsed.success) throw new ReturnRefusalError(C.INVALID_INPUT);
    return this.returns.process(ctx, orderId, parsed.data);
  }
}
