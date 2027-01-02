import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { STATUS_NAME_MAX_LENGTH } from './order-actions';
import { COD_ORDER_STATES } from './status-map';

/** Order fields an order activity row may name as changed; never their values (a note may hold buyer details). */
export const ORDER_ACTIVITY_FIELDS = [
  'status',
  'customStatusId',
  'scheduledAt',
  'cancelReasonId',
  'cancelNote',
  'isSpam',
  'deviceId',
  'comments',
  'customFields',
  'lines',
  // A manual or bulk assign (P4.S4, D4416); the timeline row names who to whom.
  'assigneeId',
  // The carrier it will be dispatched with (P5.S1).
  'carrierAccountId',
  // A processed return and a placed exchange (P5.S3); the timeline row names the other order.
  'return',
  'exchange',
  'acceptance',
  'parcelEnd',
  'parcelNeverSent',
  'parcelAtCarrier',
  'parcelHandledGoodsBack',
  'parcelHandledGoodsGone',
  'parcelFollowedAfterHand',
  'foundParcelOrder',
  'madeForFoundParcel',
  'streetOmitted',
] as const;
/** Cancel reason fields a `cancel-reason` activity row may name as changed. */
export const CANCEL_REASON_ACTIVITY_FIELDS = ['name', 'color', 'askForNote', 'archived'] as const;
/** Custom status fields a `custom-status` activity row may name as changed. */
export const CUSTOM_STATUS_ACTIVITY_FIELDS = ['name', 'description', 'color', 'kind', 'isActive'] as const;
/** Order settings a `order-settings` activity row may name as changed. */
export const ORDER_SETTINGS_ACTIVITY_FIELDS = [
  'requireCancelReason',
  'useLabelStatuses',
  'carrierSilenceDays',
] as const;

const state = z.enum(COD_ORDER_STATES);
const name = z.string().trim().min(1).max(STATUS_NAME_MAX_LENGTH);

/**
 * The whole diff of an order action's activity row: which order, the state move if any, the changed fields, and for a
 * merge the order merged into it (D4806).
 */
export const orderActivityDiffSchema = z.strictObject({
  codOrderId: idSchema,
  from: state.nullable(),
  to: state.nullable(),
  changedFields: z.array(z.enum(ORDER_ACTIVITY_FIELDS)),
  mergedOrderId: idSchema.optional(),
});

/** The whole diff of a cancel reason's activity row. */
export const cancelReasonActivityDiffSchema = z.strictObject({
  cancelReasonId: idSchema,
  name,
  changedFields: z.array(z.enum(CANCEL_REASON_ACTIVITY_FIELDS)),
});

/** The whole diff of a custom status's activity row. */
export const customStatusActivityDiffSchema = z.strictObject({
  customStatusId: idSchema,
  name,
  changedFields: z.array(z.enum(CUSTOM_STATUS_ACTIVITY_FIELDS)),
});

/** The whole diff of an order settings activity row: one row per business, so no id. */
export const orderSettingsActivityDiffSchema = z.strictObject({
  changedFields: z.array(z.enum(ORDER_SETTINGS_ACTIVITY_FIELDS)),
});

/** A valid {@link orderActivityDiffSchema} diff. */
export type OrderActivityDiff = z.output<typeof orderActivityDiffSchema>;
/** A valid {@link cancelReasonActivityDiffSchema} diff. */
export type CancelReasonActivityDiff = z.output<typeof cancelReasonActivityDiffSchema>;
/** A valid {@link customStatusActivityDiffSchema} diff. */
export type CustomStatusActivityDiff = z.output<typeof customStatusActivityDiffSchema>;
/** A valid {@link orderSettingsActivityDiffSchema} diff. */
export type OrderSettingsActivityDiff = z.output<typeof orderSettingsActivityDiffSchema>;
