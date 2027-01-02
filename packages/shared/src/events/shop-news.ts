import { z } from 'zod';
import { idSchema } from '../ids/id-schema';

/** The payload of `storefront.rows_changed` and `delivery.prices_changed`: the store whose shop pages changed. */
export const shopNewsPayloadSchema = z.object({ storeId: idSchema });
