import { DomainError, SUGGESTED_CANCEL_REASONS } from '@cod/shared';
import { EDIT_FIELDS } from '../edit/edit-diff';
import { OrderTotalChangedError } from '../edit/errors';
import {
  CANCEL_GROUP_CUSTOM,
  CANCEL_GROUP_NONE,
  OUTCOME_ERROR,
  OUTCOME_REFUSED_PREFIX,
  OUTCOME_STALE,
  SEEDED_CANCEL_GROUPS,
} from './constants';

/** What an edit changed, coarsely: the cart, the buyer's contact, the delivery type or the shipping price. */
export type EditKind = 'items' | 'buyer' | 'delivery' | 'shipping_override';

const KIND_OF_FIELD: Readonly<Record<string, EditKind>> = {
  [EDIT_FIELDS.items]: 'items',
  [EDIT_FIELDS.customerName]: 'buyer',
  [EDIT_FIELDS.phone]: 'buyer',
  [EDIT_FIELDS.wilaya]: 'buyer',
  [EDIT_FIELDS.commune]: 'buyer',
  [EDIT_FIELDS.address]: 'buyer',
  [EDIT_FIELDS.note]: 'buyer',
  [EDIT_FIELDS.deliveryType]: 'delivery',
  [EDIT_FIELDS.shippingSource]: 'shipping_override',
  [EDIT_FIELDS.shipping]: 'shipping_override',
};

/** The distinct {@link EditKind}s of an edit's changed fields, in field order. */
export function editKindsOf(fields: readonly string[]): EditKind[] {
  const kinds = fields.flatMap((field) => KIND_OF_FIELD[field] ?? []);
  return [...new Set(kinds)];
}

/**
 * True for the agent's upsell Switch: the edit only changes the units of an order that holds one variant. The server
 * cannot tell it from a hand edit of the same kind (the Switch is the edit route, D4304).
 */
export const isUpsellSwitch = (kinds: readonly EditKind[], quantities: ReadonlyMap<string, number>): boolean =>
  kinds.length === 1 && kinds[0] === 'items' && quantities.size === 1;

/**
 * The outcome label of a failed call: `stale_409` for a moved total, `refused:<code>` for any domain refusal (the
 * codes are a closed set), `error` for anything else.
 */
export function outcomeOf(error: unknown): string {
  if (error instanceof OrderTotalChangedError) return OUTCOME_STALE;
  if (error instanceof DomainError) return `${OUTCOME_REFUSED_PREFIX}${error.code}`;
  return OUTCOME_ERROR;
}

/** The reason-group label of a cancel: the suggested reason's key, `custom` for any other reason, `none` for no reason. */
export function cancelReasonGroupOf(reasonName: string | null): string {
  if (reasonName === null) return CANCEL_GROUP_NONE;
  const index = SUGGESTED_CANCEL_REASONS.findIndex((reason) => reason.name === reasonName);
  return SEEDED_CANCEL_GROUPS[index] ?? CANCEL_GROUP_CUSTOM;
}
