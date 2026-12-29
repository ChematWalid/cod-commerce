import { z } from 'zod';
import { idSchema } from '../ids/id-schema';

/** The payload of a `return.standing_changed` outbox event: that return holds its goods again, or no longer does. */
export const returnStandingChangedPayloadSchema = z.object({
  returnId: idSchema,
  codOrderId: idSchema,
  storeId: idSchema,
});
