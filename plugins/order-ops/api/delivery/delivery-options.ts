import { tenantOf } from '@cod/plugin-tenancy';
import {
  type OrderShippingQuote,
  orderShippingQuoteQuerySchema,
  stopdeskOptionsQuerySchema,
  type Town,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { DeliveryOptionsService } from '../../application/delivery/delivery-options.service';
import { OrderNotFoundError } from '../../domain/errors';
import { ActionStores } from '../action-stores';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { idOf, parseInput } from '../request-body';

/**
 * One path per delivery option handler for both API surfaces (P4.S3 Task 6): the shared schema parses the place, an
 * order's quote runs within the stores holding `orders.edit` (another's order is 404), and the stop desks are the
 * dashboard's active store's, where the caller must hold `orders.view`.
 */
@Injectable()
export class DeliveryOptions {
  constructor(
    private readonly options: DeliveryOptionsService,
    private readonly stores: ActionStores,
  ) {}

  shippingQuote(ctx: RequestContext, id: unknown, query: unknown): Promise<OrderShippingQuote> {
    const orderId = idOf(id, () => new OrderNotFoundError());
    const place = parseInput(orderShippingQuoteQuerySchema, query);
    return this.stores.run(ctx, P.edit, (caller) => this.options.shippingQuote(caller, orderId, place));
  }

  /** @throws ForbiddenError when the active store is not one the caller may view orders on. */
  stopdesks(ctx: RequestContext, query: unknown): Promise<readonly Town[]> {
    const { provinceCode } = parseInput(stopdeskOptionsQuerySchema, query);
    return this.stores.run(ctx, P.view, (caller) => {
      const { activeStoreId } = tenantOf(ctx);
      if (!caller.storeIds.includes(activeStoreId)) throw new ForbiddenError();
      return this.options.stopdesks(activeStoreId, provinceCode);
    });
  }
}
