import { type OfferOptions, type OrderEditPreview, repricePreviewInputSchema } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { OfferOptionsService } from '../../application/upsell/offer-options.service';
import { OrderNotFoundError } from '../../domain/errors';
import { ActionStores } from '../action-stores';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { idOf, parseInput } from '../request-body';

/**
 * One path per upsell handler for both API surfaces (D4304): read only, so the caller is limited to the stores
 * holding `orders.view` (another's order is 404), in one tenant transaction. The Switch is the edit's own route.
 */
@Injectable()
export class UpsellOptions {
  constructor(
    private readonly options: OfferOptionsService,
    private readonly stores: ActionStores,
  ) {}

  offerOptions(ctx: RequestContext, id: unknown): Promise<OfferOptions> {
    const orderId = idOf(id, () => new OrderNotFoundError());
    return this.stores.run(ctx, P.view, (caller) =>
      this.options.optionsOf({ ...caller, discountStoreIds: [] }, orderId),
    );
  }

  repricePreview(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderEditPreview> {
    const orderId = idOf(id, () => new OrderNotFoundError());
    const { cart } = parseInput(repricePreviewInputSchema, body);
    return this.stores.run(ctx, P.view, (caller) =>
      this.options.repricePreview({ ...caller, discountStoreIds: [] }, orderId, cart),
    );
  }
}
