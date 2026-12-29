import { z } from 'zod';
import { CARRIER_SILENCE_DAYS } from '../tracking/carrier-silence';
import { idSchema } from '../ids/id-schema';
import { ORDER_STATUSES } from '../statuses/order-statuses';
import { hasBidiControl, hasControlCharacter, hasLoneSurrogate } from '../text/control-characters';
import { ORDER_BULK_MAX } from './order-list';
import { STATUS_COLORS } from './status-colors';

/** The API status a bulk change routes through the cancel action, with its reason and note. */
const CANCELED = 'canceled' satisfies (typeof ORDER_STATUSES)[number];

/** Longest custom status or cancel reason name, and so the longest `status` a set-status request names. */
export const STATUS_NAME_MAX_LENGTH = 60;
/** Longest custom status description. */
export const STATUS_DESCRIPTION_MAX_LENGTH = 300;
/** The cancel policy's refusals; customers' block dialog explains them too (issue 619). */
export const CANCEL_REFUSAL_CODES = {
  CANCEL_REASON_REQUIRED: 'order-ops.cancel-reason-required',
  CANCEL_NOTE_REQUIRED: 'order-ops.cancel-note-required',
  CANCEL_REASON_ARCHIVED: 'order-ops.cancel-reason-archived',
  CANCEL_REASON_UNKNOWN: 'order-ops.cancel-reason-unknown',
} as const;
/** Most parcels one cancel answers for. */
const CANCEL_PARCELS_MAX = 20;
/** Longest note a cancel carries. */
export const CANCEL_NOTE_MAX_LENGTH = 500;
/** Longest order comment. */
export const ORDER_COMMENT_MAX_LENGTH = 2000;
/** How far ahead a callback may be scheduled: a later date is a typo, not a callback. */
export const SCHEDULE_MAX_DAYS_AHEAD = 365;
/** What a custom status colours: an order status, or a label on the Tracking page invisible to buyers. */
export const CUSTOM_STATUS_KINDS = ['order', 'label'] as const;

const DAY_MS = 86_400_000;

/** No control, bidi override or lone surrogate character (D2144); line breaks only where `multiLine`. */
const isCleanText = (value: string, multiLine = false): boolean =>
  !hasControlCharacter(value, { allowLineBreaks: multiLine }) && !hasBidiControl(value) && !hasLoneSurrogate(value);

/** Trimmed, non-empty text of at most `max` characters, with no control, bidi override or lone surrogate character. */
function textSchema(max: number, multiLine = false) {
  return z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => isCleanText(value, multiLine));
}

const isFutureWithinReach = (iso: string): boolean => {
  const at = Date.parse(iso);
  const now = Date.now();
  return at > now && at <= now + SCHEDULE_MAX_DAYS_AHEAD * DAY_MS;
};

const hasAKey = (value: object): boolean => Object.keys(value).length > 0;

/** `POST /orders/cancel/:id`: both fields optional; the cancel policy decides whether they are required. */
export const cancelOrderRequestSchema = z.strictObject({
  cancelReasonId: idSchema.optional(),
  note: textSchema(CANCEL_NOTE_MAX_LENGTH, true).optional(),
});

/**
 * `POST /orders/cancel/:id`: `neverSentParcelIds` are the order's parcels in doubt that the member saw and says were
 * never sent; naming one also needs `orders.parcels.settle-doubt`.
 */
export const cancelOneOrderRequestSchema = z.strictObject({
  ...cancelOrderRequestSchema.shape,
  neverSentParcelIds: z.array(idSchema).min(1).max(CANCEL_PARCELS_MAX).optional(),
});

/** `POST /orders/schedule/:id`: an ISO 8601 instant in the future, at most {@link SCHEDULE_MAX_DAYS_AHEAD} days on. */
export const scheduleOrderRequestSchema = z.strictObject({
  scheduleDate: z.iso.datetime({ offset: true }).refine(isFutureWithinReach),
});

/** `PATCH /orders/:id`: `pending` restores; any other value must name one of the business's custom statuses. */
export const setOrderStatusRequestSchema = z.strictObject({ status: textSchema(STATUS_NAME_MAX_LENGTH) });

/**
 * `POST /orders/bulk`: one status for 1 to {@link ORDER_BULK_MAX} public order ids, run order by order (D4210). A
 * cancel reason or note goes with `canceled` only.
 */
export const bulkStatusBodySchema = z
  .strictObject({
    ids: z.array(idSchema).min(1).max(ORDER_BULK_MAX),
    status: setOrderStatusRequestSchema.shape.status,
    ...cancelOrderRequestSchema.shape,
  })
  .refine((body) => body.status === CANCELED || (body.cancelReasonId === undefined && body.note === undefined));

export interface PreConfirmWarning {
  readonly checkId: string;
  readonly message: string;
  readonly lines: readonly string[];
}

/** One order's outcome in a bulk answer, in request order: `code` is the refusal's when `ok` is false. */
export interface BulkStatusResult {
  readonly id: string;
  readonly ok: boolean;
  readonly code?: string;
  readonly warnings?: readonly PreConfirmWarning[];
}

/** `POST /orders/:id/comments`. */
export const orderCommentRequestSchema = z.strictObject({ body: textSchema(ORDER_COMMENT_MAX_LENGTH, true) });

/** The codes order-ops refuses a comment with, for the plugins that write one through it: the order is full (422). */
export const ORDER_COMMENT_LIMIT_CODE = 'order-ops.comment-limit-reached';
/** The order is unknown or out of the caller's reach (404). */
export const ORDER_NOT_FOUND_CODE = 'order-ops.order-not-found';

const isApiStatus = (value: string): boolean => (ORDER_STATUSES as readonly string[]).includes(value);

const customStatusFields = {
  // A set-status naming an API status runs that status's action, so a custom status so named could never be set.
  name: textSchema(STATUS_NAME_MAX_LENGTH).refine((value) => !isApiStatus(value)),
  description: z
    .string()
    .trim()
    .max(STATUS_DESCRIPTION_MAX_LENGTH)
    .refine((value) => isCleanText(value)),
  color: z.enum(STATUS_COLORS),
  kind: z.enum(CUSTOM_STATUS_KINDS),
  isActive: z.boolean(),
};

/** `POST /custom-status`. */
export const customStatusCreateSchema = z.strictObject({
  ...customStatusFields,
  description: customStatusFields.description.default(''),
  kind: customStatusFields.kind.default('order'),
  isActive: customStatusFields.isActive.default(true),
});

/**
 * `PATCH /custom-status/:id`: at least one field. The kind is fixed at creation: orders may hold an order status, and
 * turning it into a label would leave a label on them.
 */
export const customStatusPatchSchema = z
  .strictObject(customStatusFields)
  .omit({ kind: true })
  .partial()
  .refine(hasAKey);

const cancelReasonFields = {
  name: textSchema(STATUS_NAME_MAX_LENGTH),
  color: z.enum(STATUS_COLORS),
  askForNote: z.boolean(),
};

/** `POST /cancel-reasons`. */
export const cancelReasonCreateSchema = z.strictObject({
  ...cancelReasonFields,
  askForNote: cancelReasonFields.askForNote.default(false),
});

/** `PATCH /cancel-reasons/:id`: at least one field; archiving is `DELETE`, never a patch. */
export const cancelReasonPatchSchema = z.strictObject(cancelReasonFields).partial().refine(hasAKey);

/** `PUT /order-settings`: the whole settings row; a client that leaves the silent days out does not change them. */
export const orderSettingsSchema = z.strictObject({
  requireCancelReason: z.boolean(),
  useLabelStatuses: z.boolean(),
  carrierSilenceDays: z.int().min(CARRIER_SILENCE_DAYS.min).max(CARRIER_SILENCE_DAYS.max).nullable().optional(),
});

/** A parsed {@link cancelOrderRequestSchema} body. */
export type CancelOrderRequest = z.output<typeof cancelOrderRequestSchema>;
/** A parsed {@link scheduleOrderRequestSchema} body. */
export type ScheduleOrderRequest = z.output<typeof scheduleOrderRequestSchema>;
/** A parsed {@link setOrderStatusRequestSchema} body. */
export type SetOrderStatusRequest = z.output<typeof setOrderStatusRequestSchema>;
/** A parsed {@link bulkStatusBodySchema} body. */
export type BulkStatusBody = z.output<typeof bulkStatusBodySchema>;
/** A parsed {@link orderCommentRequestSchema} body. */
export type OrderCommentRequest = z.output<typeof orderCommentRequestSchema>;
/** A parsed {@link customStatusCreateSchema} body. */
export type CustomStatusCreate = z.output<typeof customStatusCreateSchema>;
/** A parsed {@link customStatusPatchSchema} body. */
export type CustomStatusPatch = z.output<typeof customStatusPatchSchema>;
/** A parsed {@link cancelReasonCreateSchema} body. */
export type CancelReasonCreate = z.output<typeof cancelReasonCreateSchema>;
/** A parsed {@link cancelReasonPatchSchema} body. */
export type CancelReasonPatch = z.output<typeof cancelReasonPatchSchema>;
/** A parsed {@link orderSettingsSchema} body. */
export type OrderSettingsInput = z.output<typeof orderSettingsSchema>;
export type OrderSettings = Required<OrderSettingsInput>;
/** One of the {@link CUSTOM_STATUS_KINDS}. */
export type CustomStatusKind = (typeof CUSTOM_STATUS_KINDS)[number];
