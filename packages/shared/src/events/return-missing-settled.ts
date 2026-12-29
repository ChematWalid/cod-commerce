import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';

/** The payload of a `return.missing_settled` outbox event: staff settled missing units of that return, one event per settlement. */
export const returnMissingSettledPayloadSchema = z.object({
  settlementId: idSchema,
  returnId: idSchema,
  codOrderId: idSchema,
  storeId: idSchema,
  variantId: coreIdSchema,
  recordedAt: z.iso.datetime({ offset: true }),
});
