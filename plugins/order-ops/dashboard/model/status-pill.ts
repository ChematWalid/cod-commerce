import { apiStatusOf, COD_ORDER_STATES, type CodOrderState, type OrderStatus, type StatusColor } from '@cod/shared';
import { DEFAULT_STATUS_COLOR, statusColorOf } from './colors';

/** What a status pill prints and paints: the label's message id or a custom name (one of them), and its colour. */
export interface StatusPillView {
  readonly labelId: string | null;
  readonly customName: string | null;
  readonly color: StatusColor;
}

/** The catalogue id of each status's label. */
export const STATUS_LABEL_IDS: Readonly<Record<OrderStatus, string>> = {
  pending: 'order-ops.status-pending',
  confirmed: 'order-ops.status-confirmed',
  scheduled: 'order-ops.status-scheduled',
  canceled: 'order-ops.status-canceled',
  abandoned: 'order-ops.status-abandoned',
  dispatched: 'order-ops.status-dispatched',
  delivered: 'order-ops.status-delivered',
  returned: 'order-ops.status-returned',
};

/** The colour each built-in status paints with; the label is always printed beside it. */
const STATUS_COLORS_BY_STATUS: Readonly<Record<OrderStatus, StatusColor>> = {
  pending: 'amber',
  confirmed: 'teal',
  scheduled: 'blue',
  canceled: 'red',
  abandoned: 'gray',
  dispatched: 'purple',
  delivered: 'green',
  returned: 'orange',
};

/** A custom status of the business, as the pill needs it. */
export interface CustomStatusLook {
  readonly name: string;
  readonly color: string;
}

const isCodOrderState = (state: string): state is CodOrderState =>
  (COD_ORDER_STATES as readonly string[]).includes(state);

/** The pill of a row: its custom status when it has a known one, else its state in the API vocabulary. */
export function statusPillOf(
  state: string,
  customStatusId: string | null,
  customStatuses: ReadonlyMap<string, CustomStatusLook>,
): StatusPillView {
  const custom = customStatusId === null ? undefined : customStatuses.get(customStatusId);
  if (custom !== undefined) return { labelId: null, customName: custom.name, color: statusColorOf(custom.color) };
  if (!isCodOrderState(state)) return { labelId: null, customName: state, color: DEFAULT_STATUS_COLOR };
  const status = apiStatusOf(state);
  return { labelId: STATUS_LABEL_IDS[status], customName: null, color: STATUS_COLORS_BY_STATUS[status] };
}
