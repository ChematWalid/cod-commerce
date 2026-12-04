import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { buyerPhoneSchema } from '../phone/phone';
import { deviceKeySchema, SPAM_BLOCK_REASONS } from '../spam/contracts';

/**
 * The payload of `customer.banned` and `customer.unbanned` (D4511): the block row and its target, a phone (E.164) or
 * a device key, never both. Flat scalars, so it passes `validateOutboxPayload`; the key is `deviceKey`, as `*token*`
 * keys are refused.
 */
export const customerBannedPayloadSchema = z
  .strictObject({
    blockId: idSchema,
    phone: buyerPhoneSchema.nullable(),
    deviceKey: deviceKeySchema.nullable(),
    reason: z.enum(SPAM_BLOCK_REASONS),
  })
  .refine(({ phone, deviceKey }) => (phone === null) !== (deviceKey === null), {
    message: 'name a phone or a device key',
  });

/** A `customer.banned` or `customer.unbanned` payload; see {@link customerBannedPayloadSchema}. */
export type CustomerBannedPayload = z.output<typeof customerBannedPayloadSchema>;

/** The payload of `customer.unbanned`: the removed block row, same shape as the ban. */
export const customerUnbannedPayloadSchema = customerBannedPayloadSchema;

/** The payload of `device.trusted`: the device key the spam engine stops holding (D4511). */
export const deviceTrustedPayloadSchema = z.strictObject({ deviceKey: deviceKeySchema });

/** A `device.trusted` payload. */
export type DeviceTrustedPayload = z.output<typeof deviceTrustedPayloadSchema>;

/** The payload of `spam.daily-summary`: one per store and store-local day (`YYYY-MM-DD`), with its held count. */
export const spamDailySummaryPayloadSchema = z.strictObject({
  storeId: idSchema,
  day: z.iso.date(),
  heldCount: z.number().int().min(0),
});

/** A `spam.daily-summary` payload. */
export type SpamDailySummaryPayload = z.output<typeof spamDailySummaryPayloadSchema>;
