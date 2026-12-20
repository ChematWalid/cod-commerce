import {
  COD_ORDER_STATES,
  type CodOrderState,
  codOrderStateOf,
  formatDzdAmount,
  isLegalTransition,
  type MergeDuplicatesResult,
} from '@cod/shared';
import { CANCEL_KEY, CONFIRM_KEY, EDIT_KEY, SCHEDULE_KEY } from '../constants';
import type { OrderActionResultDto, OrderListPageDto, OrderListRowDto } from '../dto';

/** What a row offers its caller. The server still decides; this only hides what would be refused. */
export interface RowActionPlan {
  readonly confirm: boolean;
  readonly schedule: boolean;
  readonly cancel: boolean;
  /** Cancelled back to pending. */
  readonly restore: boolean;
  /** Setting one of the business's custom order statuses. */
  readonly setStatus: boolean;
  /** Merging a pending duplicate into its oldest twin (D4807: needs edit and cancel). */
  readonly merge: boolean;
}

const NONE: RowActionPlan = {
  confirm: false,
  schedule: false,
  cancel: false,
  restore: false,
  setStatus: false,
  merge: false,
};

const isCodOrderState = (state: string): state is CodOrderState =>
  (COD_ORDER_STATES as readonly string[]).includes(state);

/**
 * The actions a row in `state` offers a caller holding `held` (on the active store: a row of another store is
 * offered the same and refused by the server when it differs). Moves follow the legal transitions.
 */
export function rowActionPlanOf(state: string, held: ReadonlySet<string>, isDuplicate = false): RowActionPlan {
  if (!isCodOrderState(state)) return NONE;
  const may = (key: string, to: CodOrderState): boolean => held.has(key) && isLegalTransition(state, to);
  return {
    confirm: may(CONFIRM_KEY, 'Confirmed'),
    schedule: may(SCHEDULE_KEY, 'Scheduled'),
    cancel: may(CANCEL_KEY, 'Cancelled'),
    restore: state === 'Cancelled' && may(CANCEL_KEY, 'Pending'),
    setStatus: held.has(EDIT_KEY) && state !== 'Cancelled',
    merge: isDuplicate && state === 'Pending' && held.has(EDIT_KEY) && held.has(CANCEL_KEY),
  };
}

/** The `status` a set-status sends to bring a cancelled order back. */
export const RESTORE_STATUS = 'pending';

/** One change of an order's state a row asks for. */
export type OrderActionJob =
  | { readonly kind: 'confirm' }
  | { readonly kind: 'cancel'; readonly cancelReasonId?: string; readonly note?: string }
  | { readonly kind: 'schedule'; readonly scheduleDate: string }
  | { readonly kind: 'merge' }
  /** `pending` restores; any other text names a custom status. */
  | { readonly kind: 'status'; readonly status: string };

/** The REST call of a job on the order with public id `id`. */
export interface OrderActionRequest {
  readonly method: 'POST' | 'PATCH';
  readonly path: string;
  readonly body: object | undefined;
}

/** The P4.S1 route a job calls. */
export function requestOf(id: string, job: OrderActionJob): OrderActionRequest {
  switch (job.kind) {
    case 'confirm':
      return { method: 'POST', path: `/orders/confirm/${id}`, body: undefined };
    case 'cancel':
      return {
        method: 'POST',
        path: `/orders/cancel/${id}`,
        body: { cancelReasonId: job.cancelReasonId, note: job.note },
      };
    case 'schedule':
      return { method: 'POST', path: `/orders/schedule/${id}`, body: { scheduleDate: job.scheduleDate } };
    case 'merge':
      return { method: 'POST', path: `/orders/${id}/merge`, body: undefined };
    case 'status':
      return { method: 'PATCH', path: `/orders/${id}`, body: { status: job.status } };
  }
}

/** A merge answer, which names two orders, against the one-order result of the other actions. */
export const isMergeResult = (result: OrderActionResultDto | MergeDuplicatesResult): result is MergeDuplicatesResult =>
  'keptNumber' in result;

const LEFT_TO_RIGHT_ISOLATE = '\u2066';
const POP_ISOLATE = '\u2069';

/** The values of the merge toast; a toast is plain text, so each order number and the amount are isolated to read left to right. */
export function mergeToastValuesOf(result: MergeDuplicatesResult, language: string): Record<string, string> {
  const isolated = (code: string): string => `${LEFT_TO_RIGHT_ISOLATE}${code}${POP_ISOLATE}`;
  return {
    kept: isolated(result.keptNumber),
    merged: isolated(result.mergedNumber),
    total: isolated(formatDzdAmount(result.preview.after.total, language)),
  };
}

/** `row` as an action left it: the state, its custom status and the callback time. The other columns did not move. */
export function patchedRowOf(row: OrderListRowDto, result: OrderActionResultDto): OrderListRowDto {
  const state = codOrderStateOf(result.status);
  return {
    ...row,
    status: state ?? row.status,
    customStatusId: result.customStatus?.id ?? null,
    scheduledAt: result.scheduledAt,
  };
}

/** A page with the row `result` names replaced by its patched self; any other page is returned as it is. */
export function pageWithResult(page: OrderListPageDto, result: OrderActionResultDto): OrderListPageDto {
  if (!page.items.some((row) => row.id === result.id)) return page;
  return { ...page, items: page.items.map((row) => (row.id === result.id ? patchedRowOf(row, result) : row)) };
}

/** The catalogue id of the toast of a job that went through. */
export function doneMessageIdOf(job: OrderActionJob): string {
  switch (job.kind) {
    case 'confirm':
      return 'order-ops.row-confirmed';
    case 'cancel':
      return 'order-ops.row-cancelled';
    case 'schedule':
      return 'order-ops.row-scheduled';
    case 'merge':
      return 'order-ops.row-merged';
    case 'status':
      return job.status === RESTORE_STATUS ? 'order-ops.row-restored' : 'order-ops.row-status-set';
  }
}
