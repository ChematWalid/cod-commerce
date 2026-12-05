import { requirePermission } from '@cod/plugin-rbac/guard';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import type { OrderCommentView } from '../application/order-comments.service';
import type { OrderTimeline } from '../application/order-timeline.service';
import { withOrderOpsErrors } from './error-mapping';
import { OrderNotes } from './order-notes';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/** An order's timeline and staff comments on the Admin API, for the dashboard; the same handlers as the REST routes. */
@Resolver()
export class OrderNotesResolver {
  constructor(private readonly notes: OrderNotes) {}

  /** The order's status history and timeline rows (orders.view). */
  @Query()
  @requirePermission(P.view)
  codOrderTimeline(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<OrderTimeline> {
    return withOrderOpsErrors(() => this.notes.timeline(ctx, id));
  }

  /** The order's live comments (orders.view). */
  @Query()
  @requirePermission(P.view)
  codOrderComments(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<OrderCommentView[]> {
    return withOrderOpsErrors(() => this.notes.list(ctx, id));
  }

  /** Adds a comment (orders.comment). */
  @Mutation()
  @requirePermission(P.comment)
  addCodOrderComment(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('body') body: unknown,
  ): Promise<OrderCommentView> {
    return withOrderOpsErrors(() => this.notes.add(ctx, id, { body }));
  }

  /** Soft-deletes a comment (orders.comments.delete); true once deleted. */
  @Mutation()
  @requirePermission(P.commentsDelete)
  async deleteCodOrderComment(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('commentId') commentId: unknown,
  ): Promise<boolean> {
    await withOrderOpsErrors(() => this.notes.remove(ctx, id, commentId));
    return true;
  }
}
