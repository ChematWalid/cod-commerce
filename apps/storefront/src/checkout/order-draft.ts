import {
  ORDER_TIMING_MAX_MS,
  type PublicOrderDraftInput,
  type PublicQuote,
  type StorefrontCartQuoteBodyInput,
} from '@cod/shared';
import type { DraftAttribution } from './attribution';
import type { FormValues } from './form-state';

/**
 * What a draft carries besides the form and the quote: this browser's id, how long the buyer took, where the session
 * landed from (D3420) and the Turnstile token taken for this submit (D3413), each left out when there is none.
 */
export interface DraftMeta {
  readonly deviceId: string;
  /** Milliseconds since the page loaded. */
  readonly pageMs: number;
  /** Milliseconds since the buyer first typed in the form. */
  readonly formMs: number;
  readonly attribution?: DraftAttribution;
  readonly turnstileToken?: string;
}

/** A timing as the draft contract takes it: whole milliseconds within 0..`ORDER_TIMING_MAX_MS`. */
export function draftTiming(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.min(Math.max(Math.round(ms), 0), ORDER_TIMING_MAX_MS);
}

/** `text` trimmed, or nothing when blank: an address or note the buyer did not write is left out. */
function optionalText(text: string): string | undefined {
  const trimmed = text.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * The order draft of `quote`, built from `body`, the exact request that quote answered (D3309): its lines, codes,
 * destination and phone, so the server can rebuild the cart the token hashes. Name, address and note come from the
 * form. `null` when the body names no commune or phone, or the quote holds no token: nothing to submit.
 */
export function buildOrderDraft(
  values: FormValues,
  body: StorefrontCartQuoteBodyInput,
  quote: PublicQuote,
  meta: DraftMeta,
): PublicOrderDraftInput | null {
  const { destination, phone } = body;
  if (quote.quoteToken === null || !destination?.townOns || !phone) return null;
  const address = optionalText(values.address);
  const note = optionalText(values.note);
  return {
    quoteToken: quote.quoteToken,
    stopdesk: destination.stopdesk,
    codes: [...(body.codes ?? [])],
    deviceId: meta.deviceId,
    pageMs: draftTiming(meta.pageMs),
    formMs: draftTiming(meta.formMs),
    overweightFeeShown: quote.delivery.overweightFee,
    orderClient: {
      name: values.name.trim(),
      phone,
      provinceCode: destination.provinceCode,
      townOns: destination.townOns,
      ...(address !== undefined && { address }),
      ...(note !== undefined && { note }),
    },
    orderItems: body.lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
    ...(meta.attribution !== undefined && { attribution: meta.attribution }),
    ...(meta.turnstileToken !== undefined && { turnstileToken: meta.turnstileToken }),
  };
}
