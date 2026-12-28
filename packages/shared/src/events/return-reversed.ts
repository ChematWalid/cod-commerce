import { z } from 'zod';
import { idSchema } from '../ids/id-schema';

/** The payload of a `return.reversed` outbox event: what that return moved is undone, once per `returnId`. */
export const returnReversedPayloadSchema = z.object({
  returnId: idSchema,
  codOrderId: idSchema,
  storeId: idSchema,
  endId: idSchema.nullable(),
  recordedAt: z.iso.datetime({ offset: true }),
});
export type ReturnReversedPayload = z.output<typeof returnReversedPayloadSchema>;
export type ReturnReversedInput = z.input<typeof returnReversedPayloadSchema>;
