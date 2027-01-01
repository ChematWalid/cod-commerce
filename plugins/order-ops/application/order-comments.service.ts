import { ACTIVITY_ACTIONS, type OrderCommentRequest, toSnowflake } from '@cod/shared';
import { ORDER_COMMENT_MAX_PER_ORDER } from '../domain/constants';
import { OrderCommentLimitReachedError, OrderCommentNotFoundError } from '../domain/errors';
import type { ActionOrder, ActionOrderReader, OrderActivityPort } from '../domain/ports/order-actions.port';
import type {
  ActingAdministratorPort,
  OrderCommentRow,
  OrderCommentStore,
} from '../domain/ports/order-comment-store.port';
import type { OrderEventStore } from '../domain/ports/order-event-store.port';
import { type ActionCaller, callerOrderOf } from './action-caller';

/** What the order comments read and write through. */
export interface OrderCommentsPorts {
  readonly orders: ActionOrderReader;
  readonly comments: OrderCommentStore;
  readonly events: OrderEventStore;
  readonly administrator: ActingAdministratorPort;
  readonly activity: OrderActivityPort;
}

/** A comment as staff see it; `authorId` is the administrator who wrote it. */
export interface OrderCommentView {
  readonly id: string;
  readonly body: string;
  readonly authorId: string;
  readonly createdAt: Date;
}

const viewOf = ({ id, body, authorId, createdAt }: OrderCommentRow): OrderCommentView => ({
  id,
  body,
  authorId: String(authorId),
  createdAt,
});

/**
 * Staff comments on an order (P4.S1): each call reads the order within the caller's stores first (another's answers
 * not found). Adding writes the comment, a `comment` timeline row naming only its id (the text stays in one place,
 * soft-deletable) and an activity row; deleting is soft and recorded. All in the caller's transaction.
 */
export class OrderCommentsService {
  constructor(private readonly ports: OrderCommentsPorts) {}

  /** The order's live comments, oldest first. @throws {OrderNotFoundError} */
  async list(caller: ActionCaller, id: string): Promise<OrderCommentView[]> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const rows = await this.ports.comments.list(caller.scope, [order.storeId], order.id);
    return rows.map(viewOf);
  }

  /**
   * Adds a comment by the acting administrator.
   *
   * @throws {OrderNotFoundError}
   * @throws {OrderCommentLimitReachedError} once the order holds {@link ORDER_COMMENT_MAX_PER_ORDER} (D4121).
   */
  async add(
    caller: ActionCaller,
    id: string,
    request: OrderCommentRequest,
    now = new Date(),
  ): Promise<OrderCommentView> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    // shortcut: two adds at once may pass the count together and exceed the cap by one, harmless for a soft bound.
    if ((await this.ports.comments.countOf(caller.scope, [order.storeId], order.id)) >= ORDER_COMMENT_MAX_PER_ORDER) {
      throw new OrderCommentLimitReachedError();
    }
    return this.write(caller, order, request.body, now);
  }

  /** Adds the reason another plugin demands for a change, also once the order is at its limit. @throws {OrderNotFoundError} */
  async addRequiredReason(caller: ActionCaller, id: string, reason: string, now = new Date()): Promise<void> {
    await this.write(caller, await callerOrderOf(this.ports.orders, caller, id), reason, now);
  }

  private async write(caller: ActionCaller, order: ActionOrder, body: string, now: Date): Promise<OrderCommentView> {
    const { scope } = caller;
    const authorId = await this.ports.administrator.idOf(scope);
    const comment = { storeId: order.storeId, codOrderId: order.id, authorId, body, createdAt: now };
    const commentId = await this.ports.comments.insert(scope, comment);
    await this.ports.events.append(scope, {
      storeId: order.storeId,
      codOrderId: order.id,
      kind: 'comment',
      from: null,
      to: null,
      actorId: authorId,
      actorKind: 'staff',
      payload: { commentId },
      occurredAt: now,
    });
    await this.record(caller, order, 'Order comment added');
    return viewOf({ ...comment, id: commentId });
  }

  /** Soft-deletes the order's comment `commentId`. @throws {OrderNotFoundError} @throws {OrderCommentNotFoundError} */
  async remove(caller: ActionCaller, id: string, commentId: string, now = new Date()): Promise<void> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const key = { codOrderId: order.id, id: commentId };
    if (!(await this.ports.comments.softDelete(caller.scope, [order.storeId], key, now))) {
      throw new OrderCommentNotFoundError();
    }
    await this.record(caller, order, 'Order comment deleted');
  }

  private record({ scope }: ActionCaller, order: ActionOrder, summary: string): Promise<void> {
    return this.ports.activity.recordOrder(scope, {
      action: ACTIVITY_ACTIONS.ORDER_UPDATED,
      summary,
      storeId: order.storeId,
      diff: { codOrderId: toSnowflake(order.id), from: null, to: null, changedFields: ['comments'] },
    });
  }
}
