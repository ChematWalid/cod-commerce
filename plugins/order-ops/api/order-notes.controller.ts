import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import type { OrderCommentView } from '../application/order-comments.service';
import type { OrderTimeline } from '../application/order-timeline.service';
import { OrderOpsRestErrorFilter } from './error-mapping';
import { OrderNotes } from './order-notes';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/**
 * An order's timeline and staff comments over REST (ADR 0017), staff only. `:id` is the public `cod_order` id (ADR
 * 0003); an order outside the stores where the caller holds the handler's permission is 404, another business's alike.
 */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class OrderNotesController {
  constructor(private readonly notes: OrderNotes) {}

  /** `{statusHistory: [{date, status, duration}], events: [...]}`: durations in ms, the current stage open. */
  @Get(':id/timeline')
  @requirePermission(P.view)
  timeline(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OrderTimeline> {
    return this.notes.timeline(ctx, id);
  }

  /** The order's live comments, oldest first. */
  @Get(':id/comments')
  @requirePermission(P.view)
  comments(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OrderCommentView[]> {
    return this.notes.list(ctx, id);
  }

  /** Adds `{body}` as the signed-in administrator's comment. */
  @Post(':id/comments')
  @requirePermission(P.comment)
  addComment(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<OrderCommentView> {
    return this.notes.add(ctx, id, body);
  }

  /** Soft-deletes a comment; 404 `order-ops.comment-not-found` for one the order has not (or no longer) got. */
  @Delete(':id/comments/:commentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(P.commentsDelete)
  deleteComment(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ): Promise<void> {
    return this.notes.remove(ctx, id, commentId);
  }
}
