import {
  abandonedCheckoutBodySchema,
  type LineProblemReason,
  type Quote,
  quoteLineOf,
  type QuoteRequestInput,
} from '@cod/shared';
import { AbandonedBodyInvalidError, type AbandonedCapture } from './abandoned-checkout';
import { ABANDONED_RETENTION_DAYS } from './constants';
import type { HeldDraft } from './rows';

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
    items: orderItems.map(quoteLineOf),
    fbp: fbp ?? null,
  };
}

/** What a held submit's form captures (#342): the draft's buyer, destination and cart, as a send would store them. */
export function abandonedCaptureOfDraft(draft: HeldDraft): AbandonedCapture {
  const { deviceId, fbp, stopdesk, orderClient, orderItems } = draft;
  return {
    deviceId,
    phoneE164: orderClient.phone,
    customerName: orderClient.name,
    wilayaCode: orderClient.provinceCode,
    communeOns: Number(orderClient.townOns),
    address: orderClient.address ?? null,
    stopdesk,
    items: orderItems.map(quoteLineOf),
    fbp: fbp ?? null,
  };
}

/** The last-activity instant before which a row is purged: {@link ABANDONED_RETENTION_DAYS} before `now`. */
export function abandonedPurgeCutoff(now: Date): Date {
  return new Date(now.getTime() - ABANDONED_RETENTION_DAYS * MS_PER_DAY);
}

/**
 * The quote that asks the signed store which of the capture's variants its own channel sells (#340): the cart lines
 * alone, with no destination, phone, code or add-on, so it reads no fee table and no buyer history.
 */
export function abandonedQuoteRequestOf(capture: AbandonedCapture): QuoteRequestInput {
  return { channel: 'storefront', lines: capture.items.map(quoteLineOf) };
}

/**
 * The capture without the items whose variant the signed store does not sell (unknown, another store's, disabled,
 * hidden or unpriced), or null when none is left (#340), and without the contents of a refused pack. A forged body can
 * then never store another store's variant id, which a later re-price or name lookup could resolve outside the row's
 * own store.
 */
export function withSellableItems(
  capture: AbandonedCapture,
  { lines, lineProblems }: Pick<Quote, 'lines' | 'lineProblems'>,
): AbandonedCapture | null {
  const refusedFor = (...reasons: readonly LineProblemReason[]) =>
    lineProblems.filter(({ reason }) => reasons.includes(reason));
  const sold = new Set(lines.map(({ variantId }) => variantId));
  const misfits = refusedFor('not-available', 'choice-needed', 'pack-changed');
  const isUnchecked = refusedFor('too-many-units', 'too-many-products').length > 0;
  const isMisfit = (variantId: string, at: number) =>
    misfits.some((problem) => (problem.line == null ? problem.variantId === variantId : problem.line === at));
  const items = capture.items
    .map(({ variantId, quantity, contents }, at) =>
      quoteLineOf({ variantId, quantity, contents: isUnchecked || isMisfit(variantId, at) ? null : contents }),
    )
    .filter(({ variantId }) => sold.has(variantId));
  return items.length === 0 ? null : { ...capture, items };
}
