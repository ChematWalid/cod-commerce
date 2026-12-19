import { tenantOf } from '@cod/plugin-tenancy';
import {
  createOrderRequestSchema,
  duplicateOrderRequestSchema,
  idempotencyKeySchema,
  orderQuoteRequestSchema,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import type { ActionCaller } from '../application/action-caller';
import { ManualOrderService } from '../application/create/manual-order.service';
import {
  type DuplicatedOrder,
  DuplicateOrderService,
  type DuplicatePrefill,
} from '../application/duplicate-order.service';
import type { NewOrder } from '../application/idempotent-placement';
import { PreConfirmService, type PreConfirmView } from '../application/pre-confirm.service';
import type { OrderTotals } from '../domain/ports/duplicate-order.port';
import { IdempotencyKeyRequiredError, OrderNotFoundError } from '../domain/errors';
import { ActionStores } from './action-stores';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';
import { idOf, parseInput } from './request-body';

const orderIdOf = (id: unknown): string => idOf(id, () => new OrderNotFoundError());

/** The idempotency key of a placement (D4300): a header value or a GraphQL argument, a uuid. */
const idempotencyKeyOf = (key: unknown): string => {
  const parsed = idempotencyKeySchema.safeParse(key);
  if (!parsed.success) throw new IdempotencyKeyRequiredError();
  return parsed.data;
};

/**
 * The store a create or its quote is for (D4117): the dashboard's active store, as the placer needs (its scope never
 * comes from a body alone), and one where the caller holds `orders.create` and `orders.view`.
 *
 * @throws ForbiddenError for any other store id.
 */
const assertCreateStore = (ctx: RequestContext, caller: ActionCaller, storeId: string): void => {
  if (storeId !== tenantOf(ctx).activeStoreId || !caller.storeIds.includes(storeId)) throw new ForbiddenError();
};

/**
 * One path per create, duplicate and pre-confirm handler for both API surfaces (pattern of `OrderActions`): parse with the
 * shared schema, then run the use case as the caller limited to the stores holding the handler's permission, in one
 * tenant transaction. An order outside those stores is not found and nothing is placed.
 */
@Injectable()
export class OrderDuplicates {
  constructor(
    private readonly duplicates: DuplicateOrderService,
    private readonly preConfirms: PreConfirmService,
    private readonly manual: ManualOrderService,
    private readonly stores: ActionStores,
  ) {}

  quote(ctx: RequestContext, body: unknown): Promise<OrderTotals> {
    const input = parseInput(orderQuoteRequestSchema, body);
    return this.stores.run(ctx, P.create, (caller) => {
      assertCreateStore(ctx, caller, input.storeId);
      return this.manual.quote(caller, input);
    });
  }

  create(ctx: RequestContext, body: unknown, key: unknown): Promise<NewOrder> {
    const input = parseInput(createOrderRequestSchema, body);
    const idempotencyKey = idempotencyKeyOf(key);
    return this.stores.run(ctx, P.create, (caller) => {
      assertCreateStore(ctx, caller, input.storeId);
      return this.manual.create(caller, input, idempotencyKey);
    });
  }

  prefill(ctx: RequestContext, id: unknown): Promise<DuplicatePrefill> {
    const orderId = orderIdOf(id);
    return this.stores.run(ctx, P.create, (caller) => this.duplicates.prefill(caller, orderId));
  }

  duplicate(ctx: RequestContext, id: unknown, body: unknown, key: unknown): Promise<DuplicatedOrder> {
    const orderId = orderIdOf(id);
    const input = parseInput(duplicateOrderRequestSchema, body);
    const idempotencyKey = idempotencyKeyOf(key);
    return this.stores.run(ctx, P.create, (caller) =>
      this.duplicates.duplicate(caller, orderId, input, idempotencyKey),
    );
  }

  preConfirm(ctx: RequestContext, id: unknown): Promise<PreConfirmView> {
    const orderId = orderIdOf(id);
    return this.stores.run(ctx, P.confirm, (caller) => this.preConfirms.check(caller, orderId));
  }
}
