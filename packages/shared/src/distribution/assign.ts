import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { ORDER_BULK_MAX } from '../orders/order-list';

/** `POST /orders/assignee`: 1 to {@link ORDER_BULK_MAX} distinct orders to one member, or `null` to unassign (D4416). */
export const assignRequestSchema = z.strictObject({
  orderIds: z
    .array(idSchema)
    .min(1)
    .max(ORDER_BULK_MAX)
    .refine((ids) => new Set(ids).size === ids.length),
  assigneeId: idSchema.nullable(),
});

/** A parsed assign request. */
export type AssignRequest = z.output<typeof assignRequestSchema>;

/**
 * What happened to one order of a bulk assign; `failed`: a fault rolled that order back alone, the others went on
 * (D4416).
 */
export const ASSIGN_OUTCOMES = ['assigned', 'unchanged', 'not-found', 'refused', 'failed'] as const;
/** One of the {@link ASSIGN_OUTCOMES}. */
export type AssignOutcome = (typeof ASSIGN_OUTCOMES)[number];

/** `POST /orders/assignee` answer: one outcome per order, in request order. */
export interface AssignResult {
  readonly results: readonly { readonly orderId: string; readonly outcome: AssignOutcome }[];
}
