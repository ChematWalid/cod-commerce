import type { ActionOrder, OrderFlags } from './ports/order-actions.port';
import type { OrderTimelineEntry } from './ports/order-event-store.port';

/**
 * The `edit` timeline row of a flag write by staff: the changed field names, and of the values only ids and times
 * (`customStatusId`, `scheduledAt`), never buyer details.
 */
export const editEntryOf = (
  order: Pick<ActionOrder, 'id' | 'storeId'>,
  actorId: number,
  changedFields: readonly string[],
  { customStatusId, scheduledAt }: OrderFlags = {},
): OrderTimelineEntry => ({
  codOrderId: order.id,
  storeId: order.storeId,
  kind: 'edit',
  actorKind: 'staff',
  actorId,
  payload: {
    changedFields,
    ...(customStatusId === undefined ? {} : { customStatusId }),
    ...(scheduledAt === undefined ? {} : { scheduledAt: scheduledAt?.toISOString() ?? null }),
  },
});

/** The `fields` a patch sets to a value other than the current one, in `fields` order: what an activity row names. */
export function changedFieldsOf<T extends object, K extends keyof T & string>(
  current: T,
  patch: Partial<T>,
  fields: readonly K[],
): K[] {
  return fields.filter((field) => patch[field] !== undefined && patch[field] !== current[field]);
}

/** The part of `patch` that `fields` name. */
export function pickFields<T extends object>(patch: Partial<T>, fields: readonly (keyof T)[]): Partial<T> {
  return Object.fromEntries(fields.map((field) => [field, patch[field]])) as Partial<T>;
}
