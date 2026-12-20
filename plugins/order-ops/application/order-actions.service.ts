import {
  ACTIVITY_ACTIONS,
  apiStatusOf,
  type CancelOrderRequest,
  type CodOrderState,
  ORDER_ACTIVITY_FIELDS,
  type OrderStatus,
  type ScheduleOrderRequest,
  type StatusColor,
  type TenantScope,
  toSnowflake,
} from '@cod/shared';
import { cancelReasonOf } from '../domain/cancel-policy';
import { OrderMergeRestoreRefusedError } from '../domain/merge/errors';
import { cancelReasonGroupOf } from '../domain/signals/classify';
import { editEntryOf } from '../domain/changed-fields';
import { NO_REASON_GIVEN } from '../domain/constants';
import {
  IllegalTransitionError,
  OrderConfirmBlockedError,
  OrderDeviceMissingError,
  OrderMoveConflictError,
  OrderNotPendingError,
  OrderStatusUnknownError,
} from '../domain/errors';
import type { CancelReasonStore } from '../domain/ports/cancel-reason-store.port';
import type { CustomStatusStore } from '../domain/ports/custom-status-store.port';
import type { ActingAdministratorPort } from '../domain/ports/order-comment-store.port';
import type { MergedOrderLookup, OrderTimelineWriter } from '../domain/ports/order-event-store.port';
import type {
  ActionOrder,
  ActionOrderReader,
  DeviceTrustPort,
  MoveDetails,
  OrderActivityPort,
  OrderFlags,
  OrderFlagsPort,
  OrderMovePort,
  PreConfirmPort,
} from '../domain/ports/order-actions.port';
import type { OrderSettingsStore } from '../domain/ports/order-settings-store.port';
import type { PreConfirmWarning } from '../domain/pre-confirm';
import { transitionStep } from '../domain/transitions';
import { type ActionCaller, callerOrderOf } from './action-caller';

type ChangedField = (typeof ORDER_ACTIVITY_FIELDS)[number];

/** A move's details and the fields its activity row names. */
interface MoveWrite {
  readonly details: MoveDetails;
  readonly changed: ChangedField[];
}

/** The field a flag write changes and its activity summary. */
interface FlagRow {
  readonly field: ChangedField;
  readonly summary: string;
}

/** An activity row: the state entered (null for no move), the changed fields, the summary and a flag write's flags. */
interface ActivityRow {
  readonly to: CodOrderState | null;
  readonly changedFields: ChangedField[];
  readonly summary: string;
  readonly flags?: OrderFlags;
}

/** What the order actions read and write through. */
export interface OrderActionsPorts {
  readonly orders: ActionOrderReader;
  readonly moves: OrderMovePort;
  readonly flags: OrderFlagsPort;
  readonly preConfirm: PreConfirmPort;
  readonly devices: DeviceTrustPort;
  readonly reasons: CancelReasonStore;
  readonly statuses: CustomStatusStore;
  readonly settings: OrderSettingsStore;
  readonly activity: OrderActivityPort;
  readonly timeline: OrderTimelineWriter;
  /** The administrator behind the request, named on an edit's timeline row. */
  readonly administrator: ActingAdministratorPort;
  readonly merges: MergedOrderLookup;
}

/** An order after an action, as the lists show it (ADR 0003: the public id, never Vendure's). */
export interface OrderActionResult {
  readonly id: string;
  readonly orderNumber: string | null;
  readonly storeId: string;
  /** The API's lowercase status (D4101). */
  readonly status: OrderStatus;
  readonly customStatus: { readonly id: string; readonly name: string; readonly color: StatusColor } | null;
  readonly statusSince: Date;
  readonly scheduledAt: Date | null;
  readonly confirmedAt: Date | null;
  readonly cancelReasonId: string | null;
  readonly isSpam: boolean;
  /** The pre-confirm warnings of a confirm that moved the order; empty otherwise. */
  readonly warnings: readonly PreConfirmWarning[];
}

const SUMMARY_OF_MOVE: Partial<Record<CodOrderState, string>> = {
  Confirmed: 'Order confirmed',
  Cancelled: 'Order cancelled',
  Pending: 'Order restored',
  Scheduled: 'Order scheduled',
};

/**
 * The merchant order actions (P4.S1, ADR 0009): confirm, cancel, restore, schedule, custom status, spam flag and
 * trusted device. Each reads the order within the caller's stores (another's answers not found), checks the move and
 * its inputs before anything is written, then moves or flags the order and records one activity row, all in the
 * caller's transaction. Asking for the state the order holds changes nothing.
 */
export class OrderActionsService {
  constructor(private readonly ports: OrderActionsPorts) {}

  /** Confirms once; the pre-confirm checks run on a real move only. @throws {OrderConfirmBlockedError} */
  async confirm(caller: ActionCaller, id: string): Promise<OrderActionResult> {
    const order = await this.orderOf(caller, id);
    if (transitionStep(order.status, 'Confirmed') === 'already-there') return this.resultOf(caller, id);
    const { warnings, blocked } = await this.ports.preConfirm.run(caller.scope, order);
    if (blocked !== undefined) throw new OrderConfirmBlockedError(blocked.reason);
    await this.move(caller.scope, order, 'Confirmed', { details: {}, changed: ['status'] });
    return this.resultOf(caller, id, warnings);
  }

  /** Cancels with the reason the business's policy allows (`cancelReasonOf`), checked before the move. */
  async cancel(caller: ActionCaller, id: string, request: CancelOrderRequest): Promise<OrderActionResult> {
    const order = await this.orderOf(caller, id);
    if (transitionStep(order.status, 'Cancelled') === 'already-there') return this.resultOf(caller, id);
    const cancel = await this.cancelOf(caller.scope, request);
    const changed: ChangedField[] = ['status'];
    if (cancel.reasonId !== null) changed.push('cancelReasonId');
    if (cancel.note !== null) changed.push('cancelNote');
    await this.move(caller.scope, order, 'Cancelled', { details: { cancel }, changed });
    return this.resultOf(caller, id);
  }

  /** Brings a cancelled order back to pending (the restore). @throws {IllegalTransitionError} from any other state. */
  restore(caller: ActionCaller, id: string): Promise<OrderActionResult> {
    return this.backToPending(caller, id, 'Cancelled');
  }

  /** Takes a scheduled order back to pending (D4118). @throws {IllegalTransitionError} from any other state. */
  unschedule(caller: ActionCaller, id: string): Promise<OrderActionResult> {
    return this.backToPending(caller, id, 'Scheduled');
  }

  /** The order's state, for routing a `pending` request to restore or unschedule. */
  async statusOf(caller: ActionCaller, id: string): Promise<CodOrderState> {
    return (await this.orderOf(caller, id)).status;
  }

  /** Schedules a callback; a scheduled order only gets the new time. */
  async schedule(caller: ActionCaller, id: string, request: ScheduleOrderRequest): Promise<OrderActionResult> {
    const order = await this.orderOf(caller, id);
    const scheduledAt = new Date(request.scheduleDate);
    if (transitionStep(order.status, 'Scheduled') === 'move') {
      await this.move(caller.scope, order, 'Scheduled', {
        details: { scheduledAt },
        changed: ['status', 'scheduledAt'],
      });
    } else {
      const row = { field: 'scheduledAt', summary: 'Order callback rescheduled' } as const;
      await this.flag(caller.scope, order, { scheduledAt }, row);
    }
    return this.resultOf(caller, id);
  }

  /** Sets the active custom order status named `name`. @throws {OrderStatusUnknownError} for any other name. */
  async setCustomStatus(caller: ActionCaller, id: string, name: string): Promise<OrderActionResult> {
    const order = await this.orderOf(caller, id);
    const statuses = await this.ports.statuses.list(caller.scope);
    const status = statuses.find((row) => row.kind === 'order' && row.isActive && row.name === name);
    if (status === undefined) throw new OrderStatusUnknownError();
    if (order.customStatusId !== status.id) {
      const row = { field: 'customStatusId', summary: 'Order status set' } as const;
      await this.flag(caller.scope, order, { customStatusId: status.id }, row);
    }
    return this.resultOf(caller, id);
  }

  /** Flags a pending order as spam (D4114: the flag only). @throws {OrderNotPendingError} */
  async markSpam(caller: ActionCaller, id: string): Promise<OrderActionResult> {
    const order = await this.orderOf(caller, id);
    if (order.isSpam) return this.resultOf(caller, id);
    if (order.status !== 'Pending') throw new OrderNotPendingError();
    await this.flag(caller.scope, order, { isSpam: true }, { field: 'isSpam', summary: 'Order marked as spam' });
    return this.resultOf(caller, id);
  }

  /** Announces the order's device as trusted. @throws {OrderDeviceMissingError} for an order without one. */
  async trustDevice(caller: ActionCaller, id: string): Promise<OrderActionResult> {
    const order = await this.orderOf(caller, id);
    if (order.deviceId === null) throw new OrderDeviceMissingError();
    const row: ActivityRow = { to: null, changedFields: ['deviceId'], summary: 'Order device trusted' };
    if (await this.ports.devices.trust(caller.scope, order, order.deviceId))
      await this.record(caller.scope, order, row);
    return this.resultOf(caller, id);
  }

  private orderOf(caller: ActionCaller, id: string): Promise<ActionOrder> {
    return callerOrderOf(this.ports.orders, caller, id);
  }

  private async backToPending(caller: ActionCaller, id: string, from: CodOrderState): Promise<OrderActionResult> {
    const order = await this.orderOf(caller, id);
    if (order.status === 'Pending') return this.resultOf(caller, id);
    if (order.status !== from) throw new IllegalTransitionError(order.status, 'Pending');
    if (from === 'Cancelled' && (await this.ports.merges.isMergedAway(caller.scope, order.id))) {
      throw new OrderMergeRestoreRefusedError();
    }
    await this.move(caller.scope, order, 'Pending', { details: {}, changed: ['status'] });
    return this.resultOf(caller, id);
  }

  /** The cancel to record: reason ids are looked up among the business's own, so a foreign id is unknown. */
  private async cancelOf(scope: TenantScope, request: CancelOrderRequest): Promise<NonNullable<MoveDetails['cancel']>> {
    const [settings, reasons] = await Promise.all([this.ports.settings.get(scope), this.ports.reasons.list(scope)]);
    const reason = reasons.find((row) => row.id === request.cancelReasonId) ?? null;
    const outcome = cancelReasonOf({
      requireReason: settings.requireCancelReason,
      reasonsConfigured: reasons.some((row) => !row.archived),
      reasonId: request.cancelReasonId,
      reason,
      note: request.note,
    });
    return {
      reasonId: outcome === NO_REASON_GIVEN ? null : outcome.reasonId,
      note: request.note ?? null,
      source: 'staff',
      reasonGroup: cancelReasonGroupOf(reason?.name ?? null),
    };
  }

  /** Moves and records; a move a sibling request already made changes nothing (D4119). */
  private async move(scope: TenantScope, order: ActionOrder, to: CodOrderState, write: MoveWrite): Promise<void> {
    try {
      await this.ports.moves.move(scope, order, to, write.details);
    } catch (error) {
      if (!(error instanceof IllegalTransitionError)) throw error;
      // Vendure refuses `to → to` once a sibling committed it; read the row again to tell that from a real refusal.
      const now = await this.ports.orders.find(scope, [order.storeId], order.id);
      if (now?.status === to) return;
      if (now !== null && now.status !== order.status)
        throw new OrderMoveConflictError(order.orderId, order.status, to);
      throw error;
    }
    const summary = SUMMARY_OF_MOVE[to] ?? 'Order status changed';
    await this.record(scope, order, { to, changedFields: write.changed, summary });
  }

  private async flag(scope: TenantScope, order: ActionOrder, flags: OrderFlags, row: FlagRow): Promise<void> {
    await this.ports.flags.set(scope, order, flags);
    await this.record(scope, order, { to: null, changedFields: [row.field], summary: row.summary, flags });
  }

  /** One activity row: a move names its states; a flag none, plus an `edit` timeline row (a move's row is the hook's). */
  private async record(scope: TenantScope, order: ActionOrder, row: ActivityRow): Promise<void> {
    const { to, changedFields, summary } = row;
    if (to === null) {
      const entry = editEntryOf(order, await this.ports.administrator.idOf(scope), changedFields, row.flags);
      await this.ports.timeline.append(scope, entry);
    }
    await this.ports.activity.recordOrder(scope, {
      action: to === null ? ACTIVITY_ACTIONS.ORDER_UPDATED : ACTIVITY_ACTIONS.ORDER_STATUS_CHANGED,
      summary,
      storeId: order.storeId,
      diff: { codOrderId: toSnowflake(order.id), from: to === null ? null : order.status, to, changedFields },
    });
  }

  /** The order as it stands now, read again in the caller's transaction. */
  private async resultOf(
    caller: ActionCaller,
    id: string,
    warnings: readonly PreConfirmWarning[] = [],
  ): Promise<OrderActionResult> {
    const order = await this.orderOf(caller, id);
    const custom =
      order.customStatusId === null ? null : await this.ports.statuses.find(caller.scope, order.customStatusId);
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      storeId: order.storeId,
      status: apiStatusOf(order.status),
      customStatus: custom === null ? null : { id: custom.id, name: custom.name, color: custom.color },
      statusSince: order.statusSince,
      scheduledAt: order.scheduledAt,
      confirmedAt: order.confirmedAt,
      cancelReasonId: order.cancelReasonId,
      isSpam: order.isSpam,
      warnings,
    };
  }
}
