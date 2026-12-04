import { type CodOrderState, isLegalTransition, type TenantScope } from '@cod/shared';
import { IllegalTransitionError } from '../../domain/errors';
import type {
  ActionOrder,
  ActionOrderReader,
  DeviceTrustPort,
  MoveDetails,
  OrderActivity,
  OrderActivityPort,
  OrderFlags,
  OrderFlagsPort,
  OrderMovePort,
  PreConfirmPort,
} from '../../domain/ports/order-actions.port';
import type { PreConfirmOutcome } from '../../domain/pre-confirm';

/** A pending order of store `1`, with a device; ids are snowflake-shaped text. */
export const aPendingOrder = (id: string, over: Partial<ActionOrder> = {}): ActionOrder => ({
  id,
  orderId: `9${id}`,
  storeId: '1',
  orderNumber: '#00000001',
  status: 'Pending',
  statusSince: new Date('2026-01-01T00:00:00Z'),
  createdAt: new Date('2026-01-01T00:00:00Z'),
  deviceId: '00000000-0000-4000-8000-000000000001',
  assigneeId: null,
  isSpam: false,
  customStatusId: null,
  cancelReasonId: null,
  scheduledAt: null,
  confirmedAt: null,
  items: [{ variantId: '7', quantity: 1 }],
  ...over,
});

/**
 * Every order port in memory, per business: a move checks the shared table and writes the projection's fields, so the
 * use cases can be read back; each call is kept for the assertions.
 */
export class InMemoryOrders
  implements ActionOrderReader, OrderMovePort, OrderFlagsPort, PreConfirmPort, DeviceTrustPort, OrderActivityPort
{
  private readonly orders = new Map<string, ActionOrder[]>();
  readonly moves: { id: string; to: CodOrderState; details: MoveDetails }[] = [];
  readonly trusted: string[] = [];
  readonly activities: OrderActivity[] = [];
  /** Per order id, the state a sibling request commits just before this one moves (Vendure then refuses the move). */
  readonly siblingMoves = new Map<string, CodOrderState>();
  preConfirmRuns = 0;
  preConfirmOutcome: PreConfirmOutcome = { warnings: [] };

  add(scope: TenantScope, order: ActionOrder): void {
    this.orders.set(scope.businessId, [...(this.orders.get(scope.businessId) ?? []), order]);
  }

  find(scope: TenantScope, storeIds: readonly string[], id: string): Promise<ActionOrder | null> {
    const order = this.orders.get(scope.businessId)?.find((row) => row.id === id && storeIds.includes(row.storeId));
    return Promise.resolve(order ?? null);
  }

  move(scope: TenantScope, order: ActionOrder, to: CodOrderState, details: MoveDetails): Promise<void> {
    const sibling = this.siblingMoves.get(order.id);
    if (sibling !== undefined) {
      this.replace(scope, { ...order, status: sibling });
      throw new IllegalTransitionError(order.status, to);
    }
    if (!isLegalTransition(order.status, to)) throw new IllegalTransitionError(order.status, to);
    this.moves.push({ id: order.id, to, details });
    const cancel = to === 'Cancelled' ? (details.cancel?.reasonId ?? null) : null;
    const scheduledAt = to === 'Scheduled' ? (details.scheduledAt ?? null) : null;
    const customStatusId = details.customStatusId ?? null;
    this.replace(scope, { ...order, status: to, cancelReasonId: cancel, scheduledAt, customStatusId });
    return Promise.resolve();
  }

  set(scope: TenantScope, order: ActionOrder, flags: OrderFlags): Promise<void> {
    this.replace(scope, { ...order, ...flags });
    return Promise.resolve();
  }

  run(): Promise<PreConfirmOutcome> {
    this.preConfirmRuns += 1;
    return Promise.resolve(this.preConfirmOutcome);
  }

  trust(_scope: TenantScope, order: ActionOrder, deviceId: string): Promise<boolean> {
    const key = `${order.id}:${deviceId}`;
    if (this.trusted.includes(key)) return Promise.resolve(false);
    this.trusted.push(key);
    return Promise.resolve(true);
  }

  recordOrder(_scope: TenantScope, activity: OrderActivity): Promise<void> {
    this.activities.push(activity);
    return Promise.resolve();
  }

  private replace(scope: TenantScope, order: ActionOrder): void {
    const rows = this.orders.get(scope.businessId) ?? [];
    this.orders.set(
      scope.businessId,
      rows.map((row) => (row.id === order.id ? order : row)),
    );
  }
}
