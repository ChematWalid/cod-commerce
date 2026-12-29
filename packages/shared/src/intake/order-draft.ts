import { z } from 'zod';
import { MONEY_MAX_DZD } from '../catalog/money';
import { MAX_QUOTE_TOKEN_LENGTH } from '../pricing/constants';
import { quoteLineOf } from '../pricing/pack-contents';
import { buyerPhoneSchema } from '../phone/phone';
import { storefrontCartQuoteBodySchema, type StorefrontCartQuoteBody } from '../storefront/checkout';
import {
  BUYER_ADDRESS_MAX,
  BUYER_NAME_MAX,
  BUYER_NOTE_MAX,
  FBP_MAX_LENGTH,
  ORDER_TIMING_MAX_MS,
  USER_AGENT_MAX_LENGTH,
} from '../storefront/checkout-constants';
import { ATTRIBUTION_FIELD_MAX, TURNSTILE_TOKEN_MAX, TURNSTILE_TOKEN_PATTERN } from './constants';
import { lenientIntakeText, safeIntakeText } from './safe-text';

/*
 * The storefront submit contract (D3309, moved and extended by D3402). The draft is built so intake can rebuild the
 * exact cart the quote token hashes.
 */

const cartBodyShape = storefrontCartQuoteBodySchema.shape;
/** The destination of a quote request; the draft reuses its wilaya and commune rules, so both read codes alike. */
const destinationShape = cartBodyShape.destination.unwrap().unwrap().shape;

const timingSchema = z.number().int().min(0).max(ORDER_TIMING_MAX_MS);
const moneySchema = z.number().int().min(0).max(MONEY_MAX_DZD);
/** Optional text that may span lines, such as an address or a note. */
const optionalMultiLineText = (max: number): z.ZodOptional<z.ZodString> =>
  safeIntakeText(max, { allowLineBreaks: true, buyerTyped: true }).optional();

/** The lines of a draft: the cart-quote lines, so the quote token's cart hash can be checked against them. */
export const draftLinesSchema = cartBodyShape.lines;

/** The buyer block of a draft: who receives the parcel, and where. The phone comes out in E.164. */
export const orderClientSchema = z.object({
  name: safeIntakeText(BUYER_NAME_MAX, { buyerTyped: true }).min(1),
  phone: buyerPhoneSchema,
  provinceCode: destinationShape.provinceCode,
  townOns: destinationShape.townOns.unwrap(),
  address: optionalMultiLineText(BUYER_ADDRESS_MAX),
  note: optionalMultiLineText(BUYER_NOTE_MAX),
});

/**
 * Where the buyer came from, captured once per session from the landing URL (D3420). Untrusted: it is shown to the
 * merchant, never used to price or accept, so a field that is too long, unsafe or not text is clipped, cleaned or
 * dropped rather than refusing the order.
 */
export const attributionSchema = z.object({
  utmSource: lenientIntakeText(ATTRIBUTION_FIELD_MAX),
  utmMedium: lenientIntakeText(ATTRIBUTION_FIELD_MAX),
  utmCampaign: lenientIntakeText(ATTRIBUTION_FIELD_MAX),
  utmContent: lenientIntakeText(ATTRIBUTION_FIELD_MAX),
  utmTerm: lenientIntakeText(ATTRIBUTION_FIELD_MAX),
  referrer: lenientIntakeText(ATTRIBUTION_FIELD_MAX),
  adId: lenientIntakeText(ATTRIBUTION_FIELD_MAX),
});

/** The attribution block of a body: absent when it is not an object, so it never refuses the body it rides on. */
export const optionalAttributionSchema = attributionSchema.optional().catch(undefined);

/**
 * A Turnstile token as the widget hands it: Cloudflare's token alphabet only, so no NUL or bidi control can ride it.
 * A blank token reads as missing (D3413). Intake sends it to siteverify and never persists it: the hold and spool
 * writers drop it.
 */
const turnstileTokenSchema = z
  .string()
  .max(TURNSTILE_TOKEN_MAX)
  .regex(TURNSTILE_TOKEN_PATTERN)
  .transform((token) => (token === '' ? undefined : token))
  .optional();

/** A parsed attribution block. */
export type Attribution = z.output<typeof attributionSchema>;

/**
 * A storefront order draft (data-model.md, storefront ordering protocol item 5, without `storeId`/`businessId`: the
 * store is the one the host resolves, D3401). `codes` are the codes as sent to the quote that issued `quoteToken`, and
 * `orderItems` its lines. Unknown keys are stripped, a client `channel` among them: the server sets it (D3402). A
 * missing `turnstileToken` is a signal, never a refusal (D3413); the token is never persisted.
 */
export const publicOrderDraftSchema = z.object({
  quoteToken: z.string().min(1).max(MAX_QUOTE_TOKEN_LENGTH),
  stopdesk: z.boolean(),
  codes: cartBodyShape.codes.unwrap().default([]),
  deviceId: z.uuid(),
  pageMs: timingSchema,
  formMs: timingSchema,
  fbp: safeIntakeText(FBP_MAX_LENGTH).optional(),
  /** The overweight fee the form showed, so intake can tell a buyer who saw a surcharge from one who did not. */
  overweightFeeShown: moneySchema,
  orderClient: orderClientSchema,
  orderItems: draftLinesSchema,
  attribution: optionalAttributionSchema,
  turnstileToken: turnstileTokenSchema,
  /** The request `User-Agent` the storefront relay writes over any client value (D4502); a bad one is dropped. */
  userAgent: safeIntakeText(USER_AGENT_MAX_LENGTH).optional().catch(undefined),
});

/** An order draft as a client writes it. */
export type PublicOrderDraftInput = z.input<typeof publicOrderDraftSchema>;
/** A parsed order draft: phone in E.164. */
export type PublicOrderDraft = z.output<typeof publicOrderDraftSchema>;

/**
 * The cart-quote request a draft stands for: its lines, destination, phone and codes. It equals the parsed body of the
 * quote that issued the draft's token, so the token's cart hash can be checked against it (D3309).
 */
export function quoteRequestOfDraft(draft: PublicOrderDraft): StorefrontCartQuoteBody {
  const { orderClient } = draft;
  return {
    lines: draft.orderItems.map(quoteLineOf),
    destination: { provinceCode: orderClient.provinceCode, townOns: orderClient.townOns, stopdesk: draft.stopdesk },
    phone: orderClient.phone,
    codes: [...draft.codes],
  };
}
