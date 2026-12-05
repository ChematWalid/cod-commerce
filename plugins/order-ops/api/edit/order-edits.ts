import {
  type OrderContactEdit,
  orderContactInputSchema,
  type OrderEditInput,
  orderEditInputSchema,
  type OrderEditPreview,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ACTION_REACH, type ActionReachPort } from '../../application/action-caller';
import { type OrderEditCaller, OrderEditService } from '../../application/edit/order-edit.service';
import { contactEditOf } from '../../domain/edit/contact';
import { OrderNotFoundError } from '../../domain/errors';
import { ActionStores } from '../action-stores';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { idOf, parseInput } from '../request-body';

type EditWork = (caller: OrderEditCaller, orderId: string, input: OrderEditInput) => Promise<OrderEditPreview>;

/**
 * One path per edit handler for both API surfaces: parse with the shared schema (no business, store, channel or
 * price from the body), then run the use case as the caller limited to the stores holding `orders.edit`, in one tenant
 * transaction. A shipping source in the body also reads where the caller holds `orders.discount` (D4303).
 */
@Injectable()
export class OrderEdits {
  constructor(
    private readonly edits: OrderEditService,
    private readonly stores: ActionStores,
    @Inject(ACTION_REACH) private readonly reach: ActionReachPort<RequestContext>,
  ) {}

  preview(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderEditPreview> {
    return this.run(ctx, id, body, (caller, orderId, input) => this.edits.preview(caller, orderId, input));
  }

  edit(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderEditPreview> {
    return this.run(ctx, id, body, (caller, orderId, input) => this.edits.edit(caller, orderId, input));
  }

  /**
   * A new name, phone or address through the same edit, on the order's own cart and delivery (D4305). An omitted
   * address keeps the stored one; an explicit `null` clears it (GraphQL leaves an omitted input field out, too).
   */
  async contact(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderContactEdit> {
    const orderId = idOf(id, () => new OrderNotFoundError());
    const parsed = parseInput(orderContactInputSchema, body);
    // `parseInput` reads a null field as absent; a null address is the agent clearing it, not leaving it out.
    const clears = typeof body === 'object' && body !== null && (body as Record<string, unknown>)['address'] === null;
    const contact = clears ? { ...parsed, address: null } : parsed;
    const preview = await this.stores.run(ctx, P.edit, (caller) =>
      this.edits.edit({ ...caller, discountStoreIds: [] }, orderId, (order) => contactEditOf(order, contact)),
    );
    // shortcut: no carrier is told of a new contact yet, P5 wires the carrier call for a dispatched parcel.
    return { ...preview, carrierNotified: false };
  }

  private async run(ctx: RequestContext, id: unknown, body: unknown, work: EditWork): Promise<OrderEditPreview> {
    const orderId = idOf(id, () => new OrderNotFoundError());
    const input = parseInput(orderEditInputSchema, body);
    const discount = input.shippingPriceSource === undefined ? undefined : await this.reach.reachOf(ctx, P.discount);
    return this.stores.run(ctx, P.edit, (caller) =>
      work({ ...caller, discountStoreIds: discount?.storeIds ?? [] }, orderId, input),
    );
  }
}
