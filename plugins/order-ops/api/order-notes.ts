import { orderCommentRequestSchema } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { type OrderCommentView, OrderCommentsService } from '../application/order-comments.service';
import { type OrderTimeline, OrderTimelineService } from '../application/order-timeline.service';
import { OrderCommentNotFoundError, OrderNotFoundError } from '../domain/errors';
import { ActionStores } from './action-stores';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';
import { idOf, parseInput } from './request-body';

const orderIdOf = (id: unknown): string => idOf(id, () => new OrderNotFoundError());

/**
 * One path per timeline and comment handler for both API surfaces (pattern of `OrderActions`): parse, then run the
 * use case as the caller limited to the stores holding the handler's permission, in one tenant transaction.
 */
@Injectable()
export class OrderNotes {
  constructor(
    private readonly timelines: OrderTimelineService,
    private readonly comments: OrderCommentsService,
    private readonly stores: ActionStores,
  ) {}

  timeline(ctx: RequestContext, id: unknown): Promise<OrderTimeline> {
    const orderId = orderIdOf(id);
    return this.stores.run(ctx, P.view, (caller) => this.timelines.timeline(caller, orderId));
  }

  list(ctx: RequestContext, id: unknown): Promise<OrderCommentView[]> {
    const orderId = orderIdOf(id);
    return this.stores.run(ctx, P.view, (caller) => this.comments.list(caller, orderId));
  }

  add(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderCommentView> {
    const orderId = orderIdOf(id);
    const input = parseInput(orderCommentRequestSchema, body);
    return this.stores.run(ctx, P.comment, (caller) => this.comments.add(caller, orderId, input));
  }

  remove(ctx: RequestContext, id: unknown, commentId: unknown): Promise<void> {
    const orderId = orderIdOf(id);
    const comment = idOf(commentId, () => new OrderCommentNotFoundError());
    return this.stores.run(ctx, P.commentsDelete, (caller) => this.comments.remove(caller, orderId, comment));
  }
}
