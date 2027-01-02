import type { CodOrderState } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES } from '../constants';
import { EDIT_FIELDS } from './edit-diff';
import { OrderEditRefusedError } from './errors';

/** The states before the carrier holds the parcel: items, buyer and delivery may all change (ADR 0009 §1). */
const FULLY_EDITABLE: ReadonlySet<CodOrderState> = new Set(['Pending', 'Scheduled', 'Confirmed']);

/**
 * The states before delivery: a wrong phone or address must stay fixable while the carrier holds the parcel (D4305).
 * A live fulfilment of a `Confirmed` order counts as dispatched, so it lands here too.
 */
const CONTACT_EDITABLE: ReadonlySet<CodOrderState> = new Set([...FULLY_EDITABLE, 'PartiallyShipped', 'Shipped']);

/** The buyer's contact: what a contact edit changes, and what `order.contact_edited` announces (D4310). */
const CONTACT_FIELDS: ReadonlySet<string> = new Set([EDIT_FIELDS.customerName, EDIT_FIELDS.phone, EDIT_FIELDS.address]);

/** Whether the changed fields touch the buyer's contact (name, phone or address). */
export const touchesContact = (fields: readonly string[]): boolean => fields.some((field) => CONTACT_FIELDS.has(field));

/** The fields an edit changes without the engine: a note, a name or a street address moves no price. */
const UNPRICED_FIELDS: ReadonlySet<string> = new Set([EDIT_FIELDS.note, EDIT_FIELDS.customerName, EDIT_FIELDS.address]);

/**
 * Whether the requested fields need a re-price; a note, name or street-address edit must not re-price the
 * order at today's prices (phone, wilaya, commune and delivery type can change the price).
 */
export const needsPricing = (requested: readonly string[]): boolean =>
  requested.some((field) => !UNPRICED_FIELDS.has(field));

/**
 * What an edit may still change: everything; the contact and note once dispatched (or a fulfilment holds units); the
 * note alone once delivered, returned or cancelled.
 */
export type EditReach = 'all' | 'contact' | 'note-only';

/** What the order's own row says of its reach. */
export interface EditedOrderState {
  readonly status: CodOrderState;
  readonly hasFixedLines: boolean;
  readonly isForFoundParcel: boolean;
  readonly hasParcelInDoubt: boolean;
  readonly hasUnsettledParcel: boolean;
}

/**
 * How far an order can be edited. A live fulfilment counts as dispatched even while the order is `Confirmed`:
 * Vendure records the sale when the fulfilment goes `Pending`, so a line change would net against units already sold.
 * One whose goods reached the buyer or came back keeps its lines and price for good, whatever its status (P5.S3).
 */
export function editReachOf(
  { status, hasFixedLines, isForFoundParcel, hasParcelInDoubt }: EditedOrderState,
  hasLiveFulfilment: boolean,
): EditReach {
  if (hasFixedLines) return 'note-only';
  const keepsItsGoods = isForFoundParcel || hasLiveFulfilment || hasParcelInDoubt;
  if (FULLY_EDITABLE.has(status) && !keepsItsGoods) return 'all';
  return CONTACT_EDITABLE.has(status) ? 'contact' : 'note-only';
}

/** Whether `field` is within `reach`. */
const reaches = (reach: EditReach, field: string): boolean =>
  reach === 'all' || field === EDIT_FIELDS.note || (reach === 'contact' && CONTACT_FIELDS.has(field));

type ParcelOfOrder = Pick<EditedOrderState, 'status' | 'hasUnsettledParcel'>;

export const awaitsParcelAnswer = ({ status, hasUnsettledParcel }: ParcelOfOrder): boolean =>
  hasUnsettledParcel && FULLY_EDITABLE.has(status);

export const outOfReachCodeOf = (order: ParcelOfOrder): string =>
  awaitsParcelAnswer(order) ? ORDER_OPS_ERROR_CODES.PARCEL_IN_DOUBT : ORDER_OPS_ERROR_CODES.ORDER_NOT_EDITABLE;

/**
 * Checks an edit's requested fields against its reach.
 *
 * @throws {OrderEditRefusedError} `NOTHING_TO_EDIT` for none, `outOfReachCode` for more than the reach allows.
 */
export function assertEditable(
  reach: EditReach,
  requested: readonly string[],
  outOfReachCode: string = ORDER_OPS_ERROR_CODES.ORDER_NOT_EDITABLE,
): void {
  if (requested.length === 0) throw new OrderEditRefusedError(ORDER_OPS_ERROR_CODES.NOTHING_TO_EDIT);
  if (requested.some((field) => !reaches(reach, field))) {
    throw new OrderEditRefusedError(outOfReachCode);
  }
}
