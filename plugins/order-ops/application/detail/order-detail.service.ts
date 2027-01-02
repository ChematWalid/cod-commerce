import {
  apiStatusOf,
  type OrderDetail,
  type OrderDetailLinkedOrder,
  type OrderDetailPerson,
  type PermissionKey,
  type TenantScope,
} from '@cod/shared';
import { ORDER_DETAIL_ASSIGNMENT_HISTORY } from '../../domain/constants';
import { type ActionFlags, allowedActionsOf } from '../../domain/detail/allowed-actions';
import { assignmentPeopleOf, assignmentViewOf } from '../../domain/detail/assignment-view';
import {
  buyerViewOf,
  discountLinesOf,
  itemViewsOf,
  namedVariantIdsOf,
  pillsOf,
  productIdsWithoutContentsOf,
  totalsOf,
} from '../../domain/detail/read-model';
import { currentValuesOf } from '../../domain/custom-fields/values';
import { missingFieldsOf } from '../../domain/custom-fields/missing';
import type { StoredEditItem } from '../../domain/edit/cart';
import type { EditBuyer } from '../../domain/edit/buyer';
import { awaitsParcelAnswer, editReachOf } from '../../domain/edit/edit-rules';
import { OrderNotFoundError } from '../../domain/errors';
import type { CustomFieldStore, OrderCustomValuesPort } from '../../domain/ports/custom-field-store.port';
import type { CustomStatusStore } from '../../domain/ports/custom-status-store.port';
import { type ActionOrder, type ActionOrderReader, isExchange } from '../../domain/ports/order-actions.port';
import type { OrderCommentStore } from '../../domain/ports/order-comment-store.port';
import type {
  AdministratorNames,
  BanCapability,
  CommuneNames,
  ExchangeConflicts,
  MadeOrders,
  ManualDiscountLister,
  OrderAssignmentStates,
  OrderSourceReader,
  VariantNames,
} from '../../domain/ports/order-detail.port';
import type { MergedOrderLookup, OrderEventStore } from '../../domain/ports/order-event-store.port';
import { type ActionCaller, callerOrderOf } from '../action-caller';
import type { OrderEditor, OrderEditProjection } from '../edit/ports';

/** What the order detail reads through (D4308): the edit's own readers and the stores the page shows. */
export interface OrderDetailPorts {
  readonly orders: ActionOrderReader;
  readonly projection: Pick<OrderEditProjection, 'find'>;
  readonly editor: Pick<OrderEditor, 'lock'>;
  readonly sources: OrderSourceReader;
  readonly variants: VariantNames;
  readonly manual: ManualDiscountLister;
  readonly statuses: Pick<CustomStatusStore, 'find'>;
  readonly fields: Pick<CustomFieldStore, 'list'>;
  readonly values: OrderCustomValuesPort;
  readonly comments: Pick<OrderCommentStore, 'list'>;
  readonly administrators: AdministratorNames;
  readonly ban: BanCapability;
  readonly communes: CommuneNames;
  readonly assignments: OrderAssignmentStates;
  readonly events: Pick<OrderEventStore, 'listOf'> & MergedOrderLookup;
  readonly conflicts: ExchangeConflicts;
  readonly madeOrders: MadeOrders;
}

const linkTo = ({ id, orderNumber }: OrderDetailLinkedOrder): OrderDetailLinkedOrder => ({ id, orderNumber });

/** The permissions the caller holds on one store (the handler decides them per store, D4117). */
export type PermissionsOnStore = (storeId: string) => ReadonlySet<PermissionKey>;

/**
 * The order page's shell in one read (D4308): the order, its money and lines, buyer, discounts, custom fields, the
 * actions the caller may take and the capabilities, all computed here so the frontends hold no rule (ADR 0017). Timeline
 * and comments keep their own endpoints; the people named on this page come with the order.
 */
export class OrderDetailService {
  constructor(private readonly ports: OrderDetailPorts) {}

  /**
   * The detail of order `id`.
   *
   * @throws {OrderNotFoundError} for another business's, an unknown or an unreachable order.
   */
  async detailOf(caller: ActionCaller, id: string, permissionsOn: PermissionsOnStore): Promise<OrderDetail> {
    const { scope } = caller;
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const held = await this.ports.projection.find(scope, order.id);
    const source = await this.ports.sources.sourceOf(scope, order.id);
    if (held === null || source === null) throw new OrderNotFoundError();
    const locked = await this.ports.editor.lock(scope, order.storeId, order.orderId, false);
    const manual = await this.ports.manual.listOf(scope, order);
    const { values, missingFields } = await this.customFieldsOf(caller, order);
    const editReach = editReachOf(held, locked.hasLiveFulfilment);
    const flags = { ...(await this.factsOf(scope, order)), editReach, paymentEditable: locked.paymentEditable };
    const assignment = await this.assignmentOf(caller, order);
    return {
      id: order.id,
      storeId: order.storeId,
      orderNumber: order.orderNumber,
      createdAt: order.createdAt,
      status: apiStatusOf(order.status),
      customStatus: await this.customStatusOf(caller, order.customStatusId),
      isSpam: order.isSpam,
      ...{ scheduledAt: order.scheduledAt, confirmedAt: order.confirmedAt },
      cancelReasonId: order.cancelReasonId,
      pills: pillsOf(order.status, order.trackingStatus, order.outcome.acceptance),
      items: await this.itemsOf(caller, order.storeId, held.items),
      totals: totalsOf(held, order.outcome.collected),
      discounts: discountLinesOf(locked.quoteDiscounts, manual),
      ...(await this.buyerPartsOf(scope, held.buyer, source.isMasked)),
      ...{ assigneeId: order.assigneeId, carrierAccountId: order.carrierAccountId },
      ...{ acceptance: order.outcome.acceptance, assignment },
      ...(await this.exchangeOf(scope, order)),
      ...(await this.foundParcelOf(scope, order)),
      source: { channel: source.channel, source: source.source, attribution: source.attribution },
      customFields: { values, missingFields },
      people: await this.peopleOf(caller, order, { manual, assignment }),
      allowedActions: allowedActionsOf(order.status, permissionsOn(order.storeId), flags),
      ...{ editable: editReach === 'all', editReach },
      awaitsParcelAnswer: awaitsParcelAnswer(held),
      paymentEditable: locked.paymentEditable,
    };
  }

  /** What the order itself says of the actions it lists, its edit reach and payment aside. */
  private async factsOf(
    scope: TenantScope,
    order: ActionOrder,
  ): Promise<Omit<ActionFlags, 'editReach' | 'paymentEditable'>> {
    const mergedAway = order.status === 'Cancelled' && (await this.ports.events.isMergedAway(scope, order.id));
    const { takesAcceptance, acceptance } = order.outcome;
    const isForFoundParcel = order.foundParcelOfOrderId !== null;
    return {
      ...{ hasDevice: order.deviceId !== null, isSpam: order.isSpam, mergedAway, isExchange: isExchange(order) },
      ...{ takesAcceptance, hasAcceptance: acceptance !== null, isForFoundParcel },
    };
  }

  /**
   * The buyer, their ban standing within the caller's business and the Ban capability; a masked order never asks about
   * the standing (its phone is hidden).
   */
  private async buyerPartsOf(
    scope: TenantScope,
    buyer: EditBuyer,
    isMasked: boolean,
  ): Promise<Pick<OrderDetail, 'buyer' | 'standing' | 'capabilities'>> {
    const found = isMasked
      ? undefined
      : (await this.ports.ban.standingsOf(scope, [buyer.phoneE164])).get(buyer.phoneE164);
    const communeName = await this.ports.communes.nameOf(buyer.wilayaCode, buyer.communeOns);
    return {
      buyer: buyerViewOf(buyer, isMasked, communeName),
      standing:
        found === undefined
          ? null
          : { isBanned: found.isBanned, banReason: found.banReason, customerId: found.customerId },
      capabilities: { ban: found?.canBlock ?? false },
    };
  }

  private async exchangeOf(scope: TenantScope, { id, exchange }: ActionOrder): Promise<Pick<OrderDetail, 'exchange'>> {
    if (exchange === null) return {};
    return { exchange: { ...exchange, conflictWith: await this.ports.conflicts.conflictOf(scope, id) } };
  }

  private async foundParcelOf(
    scope: TenantScope,
    { id, storeId, foundParcelOfOrderId }: ActionOrder,
  ): Promise<Pick<OrderDetail, 'foundParcel'>> {
    const first =
      foundParcelOfOrderId === null ? null : await this.ports.orders.find(scope, [storeId], foundParcelOfOrderId);
    const made = await this.ports.madeOrders.madeForParcelsOf(scope, id);
    if (first === null && made.length === 0) return {};
    return { foundParcel: { firstOrder: first && linkTo(first), madeOrders: made.map(linkTo) } };
  }

  private async itemsOf(
    caller: ActionCaller,
    storeId: string,
    items: readonly StoredEditItem[],
  ): Promise<OrderDetail['items']> {
    const { variants } = this.ports;
    const names = await variants.namesOf(caller.scope, storeId, namedVariantIdsOf(items));
    const packProductIds = await variants.packsAmong(caller.scope, storeId, productIdsWithoutContentsOf(items));
    return itemViewsOf(items, { names, packProductIds });
  }

  private async customStatusOf(caller: ActionCaller, id: string | null): Promise<OrderDetail['customStatus']> {
    if (id === null) return null;
    const status = await this.ports.statuses.find(caller.scope, id);
    return status === null ? null : { id: status.id, name: status.name, color: status.color };
  }

  private async customFieldsOf(caller: ActionCaller, order: ActionOrder) {
    const fields = await this.ports.fields.list(caller.scope);
    const values = currentValuesOf(fields, await this.ports.values.read(caller.scope, order));
    return { values, missingFields: missingFieldsOf(fields, values) };
  }

  /** The assignment block: the order's reclaim state and its latest assignment rows (D4404). */
  private async assignmentOf(caller: ActionCaller, order: ActionOrder): Promise<OrderDetail['assignment']> {
    const state = await this.ports.assignments.stateOf(caller.scope, order.id);
    if (state === null) throw new OrderNotFoundError();
    const query = { limit: ORDER_DETAIL_ASSIGNMENT_HISTORY, kind: 'assignment' } as const;
    return assignmentViewOf(state, await this.ports.events.listOf(caller.scope, [order.storeId], order.id, query));
  }

  /**
   * The names of the live comments' authors, the manual discounts' actors and the people the assignment block names;
   * an administrator the platform lost is left out.
   */
  private async peopleOf(
    caller: ActionCaller,
    order: ActionOrder,
    named: { readonly manual: readonly { readonly actorId: number }[]; readonly assignment: OrderDetail['assignment'] },
  ): Promise<OrderDetailPerson[]> {
    const comments = await this.ports.comments.list(caller.scope, [order.storeId], order.id);
    const actorIds = named.manual.map(({ actorId }) => actorId);
    const assignmentIds = assignmentPeopleOf(order.assigneeId, named.assignment);
    const ids = [...new Set([...comments.map((comment) => comment.authorId), ...actorIds, ...assignmentIds])];
    const names = await this.ports.administrators.namesOf(caller.scope, ids);
    return ids.flatMap((id) => {
      const name = names.get(id);
      return name === undefined ? [] : [{ id: String(id), name }];
    });
  }
}
