import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { ASSIGNMENT_HOWS, ASSIGNMENT_REASONS } from './constants';

/**
 * The payload of an `assignment` order-event row (D4404): flat scalars, ids only, every key present. The recorder,
 * order-ops' creator row and the detail reader all use this one schema.
 */
export const assignmentEventPayloadSchema = z.strictObject({
  fromAssigneeId: idSchema.nullable(),
  toAssigneeId: idSchema.nullable(),
  how: z.enum(ASSIGNMENT_HOWS),
  reason: z.enum(ASSIGNMENT_REASONS),
  ruleId: idSchema.nullable(),
  hop: z.number().int().min(0).nullable(),
});

/** An `assignment` row's payload; see {@link assignmentEventPayloadSchema}. */
export type AssignmentEventPayload = z.output<typeof assignmentEventPayloadSchema>;

/** The payload of `order.assignment_flagged` (D4415): an order that used up its hops and needs a manager. */
export const assignmentFlaggedPayloadSchema = z.strictObject({
  codOrderId: idSchema,
  storeId: idSchema,
  hops: z.number().int().min(1),
});

/** An `order.assignment_flagged` payload; see {@link assignmentFlaggedPayloadSchema}. */
export type AssignmentFlaggedPayload = z.output<typeof assignmentFlaggedPayloadSchema>;
