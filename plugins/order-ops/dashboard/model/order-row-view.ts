import type { OrderListRowDto } from '../dto';
import { type CustomStatusLook, type StatusPillView, statusPillOf } from './status-pill';

/** The lookups a row reads its names from; all by the codes the row carries. */
export interface RowContext {
  readonly wilayaNames: ReadonlyMap<string, string>;
  readonly communeNames: ReadonlyMap<number, string>;
  readonly customStatuses: ReadonlyMap<string, CustomStatusLook>;
}

/** A list row as the table and the cards show it: facts only, flags only when exceptional (issue 489). */
export interface OrderRowView {
  readonly id: string;
  readonly orderId: string;
  /** The store the order belongs to, whose channel token an action on it is sent with. */
  readonly storeId: string;
  /** The `cod_order` state as served, for what the row may do next (the pill is for reading). */
  readonly state: string;
  readonly number: string | null;
  readonly createdAt: string;
  readonly customerName: string;
  readonly phone: string;
  readonly telHref: string;
  readonly wilaya: string;
  readonly commune: string | null;
  readonly itemCount: number;
  readonly delivery: string;
  readonly status: StatusPillView;
  /** When a scheduled order is to be called back; null for any other state. */
  readonly callbackAt: string | null;
  readonly assigned: boolean;
  readonly total: number;
  /** The cash to collect, only when it is not the total (an exchange). */
  readonly collect: number | null;
  /** What the list calls that cash: still to collect, or collected once delivered. */
  readonly collectLabelId: string;
  /** Earlier orders of the buyer, only when there are some. */
  readonly returning: number | null;
  readonly isDuplicate: boolean;
  /** The buyer is banned in this business (issue 525). */
  readonly isBanned: boolean;
}

/** The catalogue id of each delivery type; a type the list does not know prints as served. */
export const DELIVERY_LABEL_IDS: Readonly<Record<string, string>> = {
  home: 'order-ops.delivery-home',
  stopdesk: 'order-ops.delivery-stopdesk',
};

const SCHEDULED_STATE = 'Scheduled';
const DELIVERED_STATE = 'Delivered';

/** The view of one `GET /orders` row. */
export function orderRowViewOf(row: OrderListRowDto, context: RowContext): OrderRowView {
  return {
    id: row.id,
    orderId: row.orderId,
    storeId: row.storeId,
    state: row.status,
    number: row.orderNumber,
    createdAt: row.createdAt,
    customerName: row.customerName,
    phone: row.phoneE164,
    telHref: `tel:${row.phoneE164}`,
    wilaya: context.wilayaNames.get(row.wilayaCode) ?? row.wilayaCode,
    commune: context.communeNames.get(row.communeOns) ?? null,
    itemCount: row.itemCount,
    delivery: row.deliveryType,
    status: statusPillOf(row.status, row.customStatusId, context.customStatuses),
    callbackAt: row.status === SCHEDULED_STATE ? row.scheduledAt : null,
    assigned: row.assigneeId !== null,
    total: row.total,
    collect: row.collect === row.total ? null : row.collect,
    collectLabelId: row.status === DELIVERED_STATE ? 'order-ops.exchange-collected' : 'order-ops.exchange-collect',
    returning: row.buyerOrdersBefore > 0 ? row.buyerOrdersBefore : null,
    isDuplicate: row.isDuplicate,
    isBanned: row.standing?.isBanned ?? false,
  };
}
