import { abandonedCheckoutBodySchema } from '@cod/shared';
import { AbandonedBodyInvalidError, type AbandonedCapture } from './abandoned-checkout';
import { ABANDONED_RETENTION_DAYS } from './constants';

const MS_PER_DAY = 86_400_000;

/**
 * What a send captures (D3422): `raw` parsed by the shared abandoned contract, which requires a name, a valid phone, a
 * wilaya and a commune within the stored range, and at least one cart line. Unknown keys (a body `storeId`,
 * `businessId` or a client total) are stripped and never read (D3401, ADR 0017); the phone comes out in E.164.
 *
 * @throws {@link AbandonedBodyInvalidError} for any refusal, carrying no detail of the body.
 */
export function abandonedCaptureOf(raw: unknown): AbandonedCapture {
  const parsed = abandonedCheckoutBodySchema.safeParse(raw);
  if (!parsed.success) throw new AbandonedBodyInvalidError();
  const { deviceId, fbp, stopdesk, orderClient, orderItems } = parsed.data;
  return {
    deviceId,
    phoneE164: orderClient.phone,
    customerName: orderClient.name,
    wilayaCode: orderClient.provinceCode,
    // The contract keeps the commune to digits (TOWN_ONS_PATTERN), so it reads as a whole number.
    communeOns: Number(orderClient.townOns),
    address: orderClient.address ?? null,
    stopdesk,
    items: orderItems.map(({ variantId, quantity }) => ({ variantId, quantity })),
    fbp: fbp ?? null,
  };
}

/** The last-activity instant before which a row is purged: {@link ABANDONED_RETENTION_DAYS} before `now`. */
export function abandonedPurgeCutoff(now: Date): Date {
  return new Date(now.getTime() - ABANDONED_RETENTION_DAYS * MS_PER_DAY);
}
