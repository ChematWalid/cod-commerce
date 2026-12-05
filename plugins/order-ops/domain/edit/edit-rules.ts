import type { CodOrderState } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES } from '../constants';
import { EDIT_FIELDS } from './edit-diff';
import { OrderEditRefusedError } from './errors';

/** The states before the carrier holds the parcel: items, buyer and delivery may all change (ADR 0009 §1). */
const FULLY_EDITABLE: ReadonlySet<CodOrderState> = new Set(['Pending', 'Scheduled', 'Confirmed']);

/** The fields an edit changes without the engine: a note or a name moves no price, so the order keeps its own. */
const UNPRICED_FIELDS: ReadonlySet<string> = new Set([EDIT_FIELDS.note, EDIT_FIELDS.customerName]);

/** Whether the requested fields need a re-price; a note or name edit must not re-price the order at today's prices. */
export const needsPricing = (requested: readonly string[]): boolean =>
  requested.some((field) => !UNPRICED_FIELDS.has(field));

/** What an edit may still change: everything, or the note alone (dispatched, closed, or a fulfilment holds units). */
export type EditReach = 'all' | 'note-only';

/**
 * How far an order can be edited. A live fulfilment counts as dispatched even while the order is `Confirmed`:
 * Vendure records the sale when the fulfilment goes `Pending`, so a line change would net against units already sold.
 */
export const editReachOf = (status: CodOrderState, hasLiveFulfilment: boolean): EditReach =>
  FULLY_EDITABLE.has(status) && !hasLiveFulfilment ? 'all' : 'note-only';

/**
 * Checks an edit's requested fields against its reach.
 *
 * @throws {OrderEditRefusedError} `NOTHING_TO_EDIT` for none, `ORDER_NOT_EDITABLE` for more than the reach allows.
 */
export function assertEditable(reach: EditReach, requested: readonly string[]): void {
  if (requested.length === 0) throw new OrderEditRefusedError(ORDER_OPS_ERROR_CODES.NOTHING_TO_EDIT);
  if (reach === 'note-only' && requested.some((field) => field !== EDIT_FIELDS.note)) {
    throw new OrderEditRefusedError(ORDER_OPS_ERROR_CODES.ORDER_NOT_EDITABLE);
  }
}
