import { DomainError, orderListQuerySchema } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Logger, type RequestContext } from '@vendure/core';
import { type NamedTabCount, type OrderListAnswer, OrderListService } from '../application/order-list.service';
import { parseInput } from './request-body';

const LOG_CONTEXT = 'OrderOpsApi';
const REFUSED_EVENT = 'order-list.refused';

/** Logs a refusal by its code alone: the query may hold a buyer's phone or name (D3525). */
async function refusalsLogged<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (error instanceof DomainError) {
      Logger.info(JSON.stringify({ event: REFUSED_EVENT, code: error.code }), LOG_CONTEXT);
    }
    throw error;
  }
}

/**
 * One path per list handler for both API surfaces (pattern of `OrderDuplicates`): the query is read with the shared
 * schema the dashboard's URL also uses (D4214), an absent one as no filter.
 */
@Injectable()
export class OrderList {
  constructor(private readonly list: OrderListService<RequestContext>) {}

  page(ctx: RequestContext, query: unknown): Promise<OrderListAnswer> {
    return refusalsLogged(() => this.list.list(ctx, parseInput(orderListQuerySchema, query ?? {})));
  }

  counts(ctx: RequestContext, query: unknown): Promise<NamedTabCount[]> {
    return refusalsLogged(() => this.list.counts(ctx, parseInput(orderListQuerySchema, query ?? {})));
  }
}
