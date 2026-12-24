import { z } from 'zod';
import { COD_ORDER_STATES, type CodOrderState } from '../orders/status-map';
import { isLegalTransition } from '../orders/transitions';
import definitionsData from './definition-data.json';

/** The order groups a customer's counters count (D4702). */
export const CUSTOMER_STATUS_GROUP_KEYS = ['inProgress', 'delivered', 'returned', 'cancelled'] as const;

/** One of {@link CUSTOMER_STATUS_GROUP_KEYS}. */
export type CustomerStatusGroup = (typeof CUSTOMER_STATUS_GROUP_KEYS)[number];

/** The list tabs (D4702). */
export const CUSTOMER_VIEWS = ['all', 'repeat', 'new', 'returned', 'blocked'] as const;

/** One of {@link CUSTOMER_VIEWS}. */
export type CustomerView = (typeof CUSTOMER_VIEWS)[number];

const count = z.number().int().min(0);
const viewBoundsSchema = z.strictObject({
  ordersMin: count.optional(),
  ordersMax: count.optional(),
  returnsMin: count.optional(),
  banned: z.literal(true).optional(),
});

/** The bounds a tab puts on the list: data the list query reads, never a predicate of its own. */
export type CustomerViewBounds = z.output<typeof viewBoundsSchema>;

const states = z.array(z.enum(COD_ORDER_STATES)).min(1);

const isPartition = (groups: Record<string, readonly string[]>): boolean => {
  const grouped = Object.values(groups).flat();
  return grouped.length === COD_ORDER_STATES.length && COD_ORDER_STATES.every((state) => grouped.includes(state));
};

/** The shape `definition-data.json` must have; checked when the module loads, so a bad edit fails fast. */
const definitionsSchema = z.strictObject({
  statusGroups: z
    .strictObject({ inProgress: states, delivered: states, returned: states, cancelled: states })
    .refine(isPartition, { message: 'every order state in exactly one group' }),
  finished: z.array(z.enum(CUSTOMER_STATUS_GROUP_KEYS)).min(1),
  blockCancelInlineMax: z.number().int().positive(),
  timeZone: z.string().refine((zone) => Intl.supportedValuesOf('timeZone').includes(zone), { message: 'unknown zone' }),
  views: z.strictObject({
    all: viewBoundsSchema,
    repeat: viewBoundsSchema,
    new: viewBoundsSchema,
    returned: viewBoundsSchema,
    blocked: viewBoundsSchema,
  }),
});

const DEFINITIONS = definitionsSchema.parse(definitionsData);

/** Which order states each counter counts (D4702); every state is in exactly one group. */
export const CUSTOMER_STATUS_GROUPS: Readonly<Record<CustomerStatusGroup, readonly CodOrderState[]>> =
  DEFINITIONS.statusGroups;

/** The groups whose orders are finished, the base of "delivered x of y" (Cancelled is not finished). */
export const CUSTOMER_FINISHED_GROUPS: readonly CustomerStatusGroup[] = DEFINITIONS.finished;

/** The zone whose calendar days the list's date filters mean (D4719): customers are business-wide, Algeria's. */
export const CUSTOMERS_TIME_ZONE: string = DEFINITIONS.timeZone;

/**
 * Most unshipped orders one block cancels inline, one by one in the request; the answer counts the rest and the
 * merchant blocks again to cancel them (D4720).
 */
export const BLOCK_CANCEL_INLINE_MAX: number = DEFINITIONS.blockCancelInlineMax;

/** The bounds of each tab. */
export const CUSTOMER_VIEW_BOUNDS: Readonly<Record<CustomerView, CustomerViewBounds>> = DEFINITIONS.views;

/** The states a block may cancel: those with a legal move to `Cancelled`, so a shipped order never is. */
export const UNSHIPPED_STATES: readonly CodOrderState[] = COD_ORDER_STATES.filter((state) =>
  isLegalTransition(state, 'Cancelled'),
);
