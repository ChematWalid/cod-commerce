import { z } from 'zod';
import { COLLECTION_DIFFERENCE_CATEGORIES, MIXED_DIFFERENCE } from '../finance/collections';
import { idSchema } from '../ids/id-schema';

const amount = z.int();

/** One `carrier.collection_recorded` event per payout recorded, an opening balance included; amounts are whole DZD. */
export const carrierCollectionRecordedPayloadSchema = z.object({
  collectionId: idSchema,
  carrierAccountId: idSchema,
  walletId: idSchema.nullable(),
  coveredAmount: amount.min(0),
  charges: amount,
  expectedAmount: amount,
  receivedAmount: amount,
  difference: amount,
  differenceCategory: z.enum([...COLLECTION_DIFFERENCE_CATEGORIES, MIXED_DIFFERENCE]).nullable(),
  orderCount: z.int().min(0),
  isOpeningBalance: z.boolean(),
  recordedAt: z.iso.datetime({ offset: true }),
});

export type CarrierCollectionRecordedPayload = z.output<typeof carrierCollectionRecordedPayloadSchema>;
