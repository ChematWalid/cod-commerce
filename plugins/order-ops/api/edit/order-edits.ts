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
import type { OrderEditCaller } from '../../application/edit/edit-request';
import { type EditRequest, OrderEditService } from '../../application/edit/order-edit.service';
import { observeEdit } from '../../application/signals/observe';
import { contactEditOf } from '../../domain/edit/contact';
import { OrderNotFoundError } from '../../domain/errors';
import { ORDER_OPS_SIGNALS, type OrderFlowSignals } from '../../domain/ports/order-signals.port';
import { ActionStores } from '../action-stores';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { idOf, parseInput } from '../request-body';

type EditWork = (caller: OrderEditCaller, orderId: string, input: OrderEditInput) => Promise<OrderEditPreview>;

/**
 * One path per edit handler for both API surfaces: parse with the shared schema (no business, store, channel or
 * price from the body), then run the use case as the caller limited to the stores holding `orders.edit` or
 * `orders.items.edit`, in one tenant transaction; the use case checks each changed field (D6726). A shipping source in the body also reads where the caller holds `orders.discount` (D4303).
 */
@Injectable()
export class OrderEdits {
  constructor(
    private readonly edits: OrderEditService,
    private readonly stores: ActionStores,
    @Inject(ACTION_REACH) private readonly reach: ActionReachPort<RequestContext>,
    @Inject(ORDER_OPS_SIGNALS) private readonly signals: OrderFlowSignals,
  ) {}

  preview(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderEditPreview> {
    return this.run(ctx, id, body, (caller, orderId, input) => this.edits.preview(caller, orderId, input));
  }

  /** Records the edit's signal after its transaction settles: a commit that fails is never counted `ok`. */
  edit(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderEditPreview> {
    return observeEdit(this.signals, (seen) =>
      this.run(ctx, id, body, (caller, orderId, input) => this.edits.edit(caller, orderId, input, { seen })),
    );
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
    const request: EditRequest = (order) => contactEditOf(order, contact);
    const preview = await observeEdit(this.signals, (seen) =>
      this.stores.run(ctx, P.edit, (caller) =>
        this.edits.edit(
          { ...caller, detailStoreIds: caller.storeIds, itemStoreIds: [], discountStoreIds: [] },
          orderId,
          request,
          { seen },
        ),
      ),
    );
    // shortcut: no carrier is told of a new contact yet, P5 wires the carrier call for a dispatched parcel.
    return { ...preview, carrierNotified: false };
  }

  private async run(ctx: RequestContext, id: unknown, body: unknown, work: EditWork): Promise<OrderEditPreview> {
    const orderId = idOf(id, () => new OrderNotFoundError());
    const input = parseInput(orderEditInputSchema, body);
    const discount = input.shippingPriceSource === undefined ? undefined : await this.reach.reachOf(ctx, P.discount);
    return this.stores.runWithAny(ctx, [P.edit, P.itemsEdit], (caller, storesHolding) => {
      const held = { detailStoreIds: storesHolding(P.edit), itemStoreIds: storesHolding(P.itemsEdit) };
      return work({ ...caller, ...held, discountStoreIds: discount?.storeIds ?? [] }, orderId, input);
    });
  }
}
