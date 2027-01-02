import { z } from 'zod';
import { idSchema } from '../ids/id-schema';

/** The payload of a `return.standing_changed` outbox event: that return began or stopped holding its goods, or waiting for them. */
export const returnStandingChangedPayloadSchema = z.object({
  returnId: idSchema,
  codOrderId: idSchema,
  storeId: idSchema,
});
