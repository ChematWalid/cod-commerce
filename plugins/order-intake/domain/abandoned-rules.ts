import { type AbandonedCheckoutBody, abandonedCheckoutBodySchema, type PublicOrderDraft } from '@cod/shared';
import { AbandonedBodyInvalidError, type AbandonedCapture } from './abandoned-checkout';
import { ABANDONED_RETENTION_DAYS } from './constants';

const MS_PER_DAY = 86_400_000;

/** The fields a send and an order draft share: who, where, how and what. */
type CapturedForm = Pick<AbandonedCheckoutBody & PublicOrderDraft, 'deviceId' | 'fbp' | 'stopdesk' | 'orderItems'> & {
  readonly orderClient: AbandonedCheckoutBody['orderClient'];
};

function captureOfForm({ deviceId, fbp, stopdesk, orderClient, orderItems }: CapturedForm): AbandonedCapture {
  return {
    deviceId,
    phoneE164: orderClient.phone,
    customerName: orderClient.name,
    wilayaCode: orderClient.provinceCode,
    // Both contracts keep the commune to digits (TOWN_ONS_PATTERN), so it reads as a whole number.
    communeOns: Number(orderClient.townOns),
    address: orderClient.address ?? null,
    stopdesk,
    items: orderItems.map(({ variantId, quantity }) => ({ variantId, quantity })),
    fbp: fbp ?? null,
  };
}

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
  return captureOfForm(parsed.data);
}

/**
 * The capture of a placed order's draft (D3471): the fields a send would carry, so the intake can write the buyer's
 * row as `converted` when no send landed before the order.
 */
export function abandonedCaptureOfDraft(draft: PublicOrderDraft): AbandonedCapture {
  return captureOfForm(draft);
}

/** The last-activity instant before which a row is purged: {@link ABANDONED_RETENTION_DAYS} before `now`. */
export function abandonedPurgeCutoff(now: Date): Date {
  return new Date(now.getTime() - ABANDONED_RETENTION_DAYS * MS_PER_DAY);
}
