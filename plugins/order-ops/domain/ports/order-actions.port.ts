import type {
  ActivityAction,
  CodOrderState,
  OrderActivityDiff,
  OrderDetailAcceptance,
  OrderExchange,
  TenantScope,
} from '@cod/shared';
import type { OrderOpsAction } from '../order-moves';
import type { PreConfirmOutcome } from '../pre-confirm';

/** One line of an order, as a pre-confirm check reads it (a stock check, P6.S1). Ids are decimal strings. */
export interface ActionOrderLine {
  readonly variantId: string;
  readonly quantity: number;
}

/** What an order whose parcel ended brought in, and what was recorded of its buyer (P6.S6). */
export interface ParcelOutcome {
  /** The cash really collected, whole DZD; null while the parcel is out. */
  readonly collected: number | null;
  readonly acceptance: OrderDetailAcceptance | null;
  /** Whether staff can say what the buyer kept or paid. */
  readonly takesAcceptance: boolean;
}

/** A `cod_order` row as the order actions read it (D4100): `id` is the public id, `orderId` the Vendure order. */
export interface ActionOrder {
  readonly id: string;
  readonly orderId: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly status: CodOrderState;
  readonly statusSince: Date;
  /** When the order was placed: its `statusHistory` starts here, in `pending` (D4107). */
  readonly createdAt: Date;
  readonly deviceId: string | null;
  /** The administrator the order is assigned to (D3445), the identity an assigned-only caller must match. */
  readonly assigneeId: string | null;
  readonly isSpam: boolean;
  readonly customStatusId: string | null;
  readonly cancelReasonId: string | null;
  readonly carrierAccountId: string | null;
  /** The stage of the order's live parcel; null without one (issue 625). */
  readonly trackingStatus: string | null;
  readonly scheduledAt: Date | null;
  readonly confirmedAt: Date | null;
  /** Its place among exchanges; null for an order that is no exchange and has none (P5.S3). */
  readonly exchange: OrderExchange | null;
  readonly outcome: ParcelOutcome;
  readonly items: readonly ActionOrderLine[];
}

/** Whether `order` gives goods of another order back (P5.S3). */
export const isExchange = ({ exchange }: Pick<ActionOrder, 'exchange'>): boolean =>
  exchange !== null && exchange.ofOrderId !== null;

/** Reads the business's orders by public id. */
export interface ActionOrderReader {
  /** The order `id` when it belongs to one of `storeIds`; null for another business's or store's or an unknown id. */
  find(scope: TenantScope, storeIds: readonly string[], id: string): Promise<ActionOrder | null>;
}

/** Reads an order's pending twins (D4512), the merge's partner candidates (P4.S5b). */
export interface TwinOrderReader {
  /** Public ids of the pending twins of order `id` in `storeIds`, oldest first; none unless `id` is pending. */
  twinsOf(scope: TenantScope, storeIds: readonly string[], id: string): Promise<readonly string[]>;
}

/** What a move records beyond its states; who acts is the request's. */
export type MoveDetails = Pick<OrderOpsAction, 'cancel' | 'scheduledAt'>;

/** Moves an order through the order process (ADR 0009 §1), in the caller's transaction, on the order's store channel. */
export interface OrderMovePort {
  /**
   * @throws {OrderMoveRefusedError} when the process hook refuses the move (stock, cancelled lines, a fulfilment).
   * @throws {IllegalTransitionError} when the process has no such move.
   * @throws {OrderMoveConflictError} when another move of the order committed first.
   */
  move(scope: TenantScope, order: ActionOrder, to: CodOrderState, details: MoveDetails): Promise<void>;
}

/** Fields an action sets on an order without moving it; an absent one is left alone. */
export interface OrderFlags {
  readonly customStatusId?: string | null;
  readonly isSpam?: boolean;
  readonly scheduledAt?: Date | null;
}

/** Writes {@link OrderFlags} on the `cod_order` read model, in the caller's transaction. */
export interface OrderFlagsPort {
  set(scope: TenantScope, order: ActionOrder, flags: OrderFlags): Promise<void>;
}

/** Runs the registered pre-confirm checks (D4105) once, on the order's store. */
export interface PreConfirmPort {
  run(scope: TenantScope, order: ActionOrder): Promise<PreConfirmOutcome>;
}

/** Announces that staff trusts the device an order came from (`device.trusted`, D4104), once per order (D4117). */
export interface DeviceTrustPort {
  /** True when announced now; false when the order's device was already announced. */
  trust(scope: TenantScope, order: ActionOrder, deviceId: string): Promise<boolean>;
}

/** One order action as the business activity log records it: names of changed fields only, never values. */
export interface OrderActivity {
  readonly action: ActivityAction;
  readonly summary: string;
  readonly storeId: string;
  readonly diff: OrderActivityDiff;
}

/** The business activity log, written in the caller's transaction: the row commits with the action. */
export interface OrderActivityPort {
  recordOrder(scope: TenantScope, activity: OrderActivity): Promise<void>;
}
