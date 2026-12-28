import {
  ACTIVITY_ACTIONS,
  inOrderLockOrder,
  type MergeDuplicatesResult,
  type OrderEditInput,
  type OrderEditPreview,
  quoteLineOf,
  type TenantScope,
  toSnowflake,
} from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderEditRefusedError } from '../../domain/edit/errors';
import { OrderNotFoundError } from '../../domain/errors';
import { OrderMergeNoTwinError, OrderMergeNotPendingError } from '../../domain/merge/errors';
import { lockOrderOf, type MergePlan, type MergeSide, mergePlanOf, orderNumberOf } from '../../domain/merge/merge-plan';
import type { ActingAdministratorPort } from '../../domain/ports/order-comment-store.port';
import type { OrderTimelineWriter } from '../../domain/ports/order-event-store.port';
import type {
  ActionOrder,
  ActionOrderReader,
  OrderActivityPort,
  OrderMovePort,
  TwinOrderReader,
} from '../../domain/ports/order-actions.port';
import { type ActionCaller, callerOrderOf } from '../action-caller';
import type { OrderEditService } from '../edit/order-edit.service';
import type { EditableOrder, OrderEditor, OrderEditProjection, OrderRepricer } from '../edit/ports';
import { cancelMerged } from './cancel-merged';

/** What a merge reads and writes through; the edit is P4.S3's own service, so its re-price and checks hold. */
export interface OrderMergePorts {
  readonly orders: ActionOrderReader & TwinOrderReader;
  readonly moves: OrderMovePort;
  readonly projection: Pick<OrderEditProjection, 'find'>;
  readonly editor: Pick<OrderEditor, 'lock' | 'lockStock'>;
  readonly repricer: Pick<OrderRepricer, 'lockUses'>;
  readonly edits: Pick<OrderEditService, 'preview' | 'edit'>;
  readonly timeline: OrderTimelineWriter;
  readonly administrator: ActingAdministratorPort;
  readonly activity: OrderActivityPort;
}

/** One order of the merge as read under both locks. */
interface ReadOrder {
  readonly order: ActionOrder;
  readonly editable: EditableOrder;
  readonly side: MergeSide;
}

const variantIdsOf = ({ items }: MergeSide): string[] =>
  items.flatMap(({ variantId, contents }) => [variantId, ...(contents ?? []).map((packed) => packed.variantId)]);

const MERGE_SUMMARY = 'Duplicate orders merged';

/**
 * The caller of a merge (D4807, D6726): the stores where it holds `orders.items.edit` and `orders.cancel` reach, an
 * assignment of either limiting it.
 */
export function mergeCallerOf(edit: ActionCaller, cancel: Omit<ActionCaller, 'scope'>): ActionCaller {
  const storeIds = edit.storeIds.filter((storeId) => cancel.storeIds.includes(storeId));
  const assigned = [edit.assigned, cancel.assigned].filter((reach) => reach !== undefined);
  const first = assigned[0];
  if (first === undefined) return { scope: edit.scope, storeIds };
  const assignedStores = [...new Set(assigned.flatMap((reach) => reach.storeIds))];
  return {
    scope: edit.scope,
    storeIds,
    assigned: { storeIds: assignedStores, administratorId: first.administratorId },
  };
}

/**
 * Merges a duplicate with its oldest twin the caller reaches (P4.S5b, D4801–D4810), in the caller's one transaction:
 * reach first, then both order rows locked in ascending id order, both re-read and re-checked under the locks, the
 * use counts both may move locked (D4905), the stock of both orders locked at once, the other order cancelled (its
 * stock and offer uses freed by the cancel, D4903), the kept order edited to both carts at the previewed total, the two
 * link rows and one activity row. Any refusal rolls everything back.
 */
export class OrderMergeService {
  constructor(private readonly ports: OrderMergePorts) {}

  /**
   * @throws {OrderNotFoundError} for an order outside the caller's reach.
   * @throws {OrderMergeNotPendingError} when either order is no longer pending.
   * @throws {OrderMergeNoTwinError} when no reachable twin is left.
   * @throws {OrderEditRefusedError} `ORDER_NOT_EDITABLE` when goods of either order reached the buyer or came back.
   * @throws {OrderTotalChangedError} and the edit's refusals (stock, payment, unavailable variants).
   */
  async merge(caller: ActionCaller, id: string): Promise<MergeDuplicatesResult> {
    const clicked = await callerOrderOf(this.ports.orders, caller, id);
    if (clicked.status !== 'Pending') throw new OrderMergeNotPendingError();
    const twin = await this.oldestTwinOf(caller, clicked.id);
    const inVendure = await this.lockRowsOf(caller.scope, [clicked, twin]);
    const [own, other] = [await this.readOf(caller, clicked.id), await this.readOf(caller, twin.id)];
    const plan = mergePlanOf(own.side, other.side);
    const stillTwins = await this.ports.orders.twinsOf(caller.scope, caller.storeIds, clicked.id);
    if (!stillTwins.includes(twin.id)) throw new OrderMergeNoTwinError();
    // A pending order whose parcel once ended: a return may count its lines, so neither side may give or take units.
    // An exchange carries the credit of one order's goods and is bound to that order's parcel (D5310).
    if ([own, other].some(({ editable }) => editable.hasFixedLines || editable.isExchange))
      throw new OrderEditRefusedError(C.ORDER_NOT_EDITABLE);
    const [kept, merged] = plan.kept.id === own.side.id ? [own, other] : [other, own];
    const variantIds = [...inVendure, ...variantIdsOf(own.side), ...variantIdsOf(other.side)];
    const held = [...merged.editable.appliedOffers, ...kept.editable.appliedOffers];
    await inOrderLockOrder({
      counters: () => this.ports.repricer.lockUses(caller.scope, kept.order.storeId, held),
      stock: () => this.ports.editor.lockStock(caller.scope, kept.order.storeId, variantIds),
    });
    await cancelMerged(this.ports.moves, caller.scope, merged.order, plan.cancelNote);
    const preview = await this.editKept(caller, plan, merged.editable);
    await this.record(caller.scope, kept.order, merged.order);
    const [keptNumber, mergedNumber] = [orderNumberOf(kept.order), orderNumberOf(merged.order)];
    return { keptId: kept.order.id, keptNumber, mergedId: merged.order.id, mergedNumber, preview };
  }

  /** The oldest twin within the caller's reach and assignment; an unreachable one counts as none (D4807). */
  private async oldestTwinOf(caller: ActionCaller, id: string): Promise<ActionOrder> {
    for (const twinId of await this.ports.orders.twinsOf(caller.scope, caller.storeIds, id)) {
      try {
        return await callerOrderOf(this.ports.orders, caller, twinId);
      } catch (error: unknown) {
        // Assigned to another agent: not disclosed, the next twin is tried.
        if (!(error instanceof OrderNotFoundError)) throw error;
      }
    }
    throw new OrderMergeNoTwinError();
  }

  private async lockRowsOf(scope: TenantScope, orders: readonly ActionOrder[]): Promise<string[]> {
    const variantIds: string[] = [];
    for (const order of lockOrderOf(orders)) {
      const locked = await this.ports.editor.lock(scope, order.storeId, order.orderId, true);
      variantIds.push(...locked.variantIds);
    }
    return variantIds;
  }

  private async readOf(caller: ActionCaller, id: string): Promise<ReadOrder> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const editable = await this.ports.projection.find(caller.scope, id);
    if (editable === null) throw new OrderNotFoundError();
    const { orderNumber, storeId, status, createdAt } = order;
    const side = { id, orderNumber, storeId, status, createdAt, phoneE164: editable.buyer.phoneE164 };
    return { order, editable, side: { ...side, items: editable.items } };
  }

  /** Both carts on the kept order through the edit; no buyer and no shipping source, so a manual price stays manual. */
  private async editKept(caller: ActionCaller, plan: MergePlan, merged: EditableOrder): Promise<OrderEditPreview> {
    const editCaller = { ...caller, itemStoreIds: caller.storeIds, detailStoreIds: [], discountStoreIds: [] };
    const accepted = { acceptedContents: merged.recordedContents };
    const request: OrderEditInput = { lines: plan.lines.map(quoteLineOf), expectedTotal: 0 };
    const preview = await this.ports.edits.preview(editCaller, plan.kept.id, request, accepted);
    const seen = { ...request, expectedTotal: preview.after.total };
    return this.ports.edits.edit(editCaller, plan.kept.id, seen, accepted);
  }

  /** The link row on each order (D4805) and the merge's one activity row (D4806). */
  private async record(scope: TenantScope, kept: ActionOrder, merged: ActionOrder): Promise<void> {
    const actorId = await this.ports.administrator.idOf(scope);
    const link = { storeId: kept.storeId, kind: 'edit', actorKind: 'staff', actorId } as const;
    await this.ports.timeline.append(scope, { ...link, codOrderId: kept.id, payload: { mergedFrom: merged.id } });
    await this.ports.timeline.append(scope, { ...link, codOrderId: merged.id, payload: { mergedInto: kept.id } });
    await this.ports.activity.recordOrder(scope, {
      action: ACTIVITY_ACTIONS.ORDER_MERGED,
      summary: MERGE_SUMMARY,
      storeId: kept.storeId,
      diff: {
        codOrderId: toSnowflake(kept.id),
        from: null,
        to: null,
        changedFields: ['lines'],
        mergedOrderId: toSnowflake(merged.id),
      },
    });
  }
}
