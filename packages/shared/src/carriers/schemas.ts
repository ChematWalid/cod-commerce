import { z } from 'zod';
import { MONEY_MAX_DZD } from '../catalog/money';
import { isCleanLine } from '../delivery/schema-parts';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { textSchema } from '../orders/order-actions';
import { RETURN_PRODUCTS_MAX } from '../returns/api';
import { DISPATCH_REASONS } from './dispatch';
import { CARRIER_LIMITS } from './limits';

const dzd = z.number().int().min(0).max(MONEY_MAX_DZD);
const weightKg = z.number().int().min(0).max(CARRIER_LIMITS.weightKgMax);
const orderIds = z.array(idSchema);

/** A tracking number, or a carrier's own parcel id, as a carrier answers one; anything else names no parcel. */
export const carrierIdSchema = z.string().trim().min(1).max(CARRIER_LIMITS.carrierIdMax).refine(isCleanLine);

/** `POST /orders/dispatch` and its preflight; `agentId` is the carrier account, else each order's own; `locationId` the stock location the parcels leave from, else each store's default. */
export const dispatchRequestSchema = z.strictObject({
  ids: z
    .array(idSchema)
    .min(1)
    .max(CARRIER_LIMITS.dispatchOrders)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'duplicate ids' }),
  agentId: idSchema.optional(),
  locationId: idSchema.optional(),
  /** The member accepts that the carrier may already have these parcels. */
  retryUnanswered: z.boolean().optional(),
});

/** `POST /orders/dispatch/orders`: the orders the dialog is about to send. */
export const dispatchOrdersRequestSchema = dispatchRequestSchema.pick({ ids: true });

const unitsAtLocationSchema = z.strictObject({
  item: z.string().nullable(),
  location: z.string(),
  quantity: z.int().min(1),
});

/** One order that was not dispatched, and why; `unitsAt` says where the units are to a member who may know. */
export const dispatchFailureSchema = z.strictObject({
  codOrderId: idSchema,
  reason: z.enum(DISPATCH_REASONS),
  detail: z.string().max(CARRIER_LIMITS.detailMax).nullable(),
  unitsAt: z.array(unitsAtLocationSchema).optional(),
});

/** What `POST /orders/dispatch/preflight` answers: the orders a dispatch would refuse now. */
export const dispatchPreflightResultSchema = z.strictObject({ preflightFailures: z.array(dispatchFailureSchema) });

/** What `POST /orders/dispatch` answers. */
export const dispatchStartResultSchema = dispatchPreflightResultSchema.extend({ dispatchBatchId: idSchema });

/** What `GET /orders/dispatch/:batchId` answers: order ids by result; `pending` are still dispatching. */
export const dispatchBatchResultSchema = z.strictObject({
  dispatchBatchId: idSchema,
  dispatchedOrders: orderIds,
  nonDispatchedOrders: orderIds,
  wrongPhone: orderIds,
  provinceUnavailable: orderIds,
  townUnavailable: orderIds,
  stockShort: orderIds,
  locationShort: orderIds,
  carrierAuthFailed: orderIds,
  carrierRateLimited: orderIds,
  senderBalanceRequired: orderIds,
  validationQueued: orderIds,
  failureReasons: z.array(dispatchFailureSchema),
  pending: orderIds,
});

const accountFields = z.strictObject({
  name: z.string().trim().min(1).max(CARRIER_LIMITS.accountNameMax).refine(isCleanLine),
  autoValidate: z.boolean(),
  writeOpeningNote: z.boolean(),
  openingAllowed: z.boolean(),
  overweightAllowanceKg: weightKg.nullable().optional(),
  overweightRate: dzd.nullable().optional(),
  volumetricAllowance: weightKg.nullable().optional(),
  /** The adapter's connect form values, checked by `validateCarrierFields`. */
  fields: z
    .record(z.string().max(CARRIER_LIMITS.fieldKeyMax), z.string().max(CARRIER_LIMITS.fieldValueMax))
    .refine((values) => Object.keys(values).length <= CARRIER_LIMITS.fields),
});

/** `POST /delivery/carriers`; without a name the account takes the system's. */
export const carrierAccountCreateSchema = accountFields.extend({
  system: z.string().min(1),
  name: accountFields.shape.name.optional(),
});

/** `PATCH /delivery/carriers/:id`: the system never changes; an omitted secret field keeps the stored one. */
export const carrierAccountUpdateSchema = accountFields.partial();

/** `PUT /delivery/carriers/:id/refund-rates` (D5106); null means the business default. */
export const carrierRefundRatesSchema = z.strictObject({ home: dzd.nullable(), desk: dzd.nullable() });

/** `PATCH /orders/:id/carrier`; null clears the order's carrier. */
export const orderCarrierUpdateSchema = z.strictObject({ agentId: idSchema.nullable() });

const wasBackAtCountSchema = z.strictObject({
  variantId: coreIdSchema,
  countedAt: z.iso.datetime(),
  wasBack: z.boolean(),
});

/** Whether a product was already back when it was last counted. */
export type WasBackAtCount = z.output<typeof wasBackAtCountSchema>;

const byHandSchema = z.strictObject({
  parcelId: idSchema,
  answer: z.literal('handledByHand'),
  areGoodsBack: z.boolean(),
  wereBackAtCount: z.array(wasBackAtCountSchema).max(RETURN_PRODUCTS_MAX).optional(),
  note: textSchema(CARRIER_LIMITS.byHandNoteMax, true).optional(),
});

/** `POST /orders/:id/parcel-doubts/settle`; `parcelId` is the parcel the member saw. */
export const settleDoubtRequestSchema = z.discriminatedUnion('answer', [
  z.strictObject({ parcelId: idSchema, answer: z.literal('neverSent') }),
  z.strictObject({
    parcelId: idSchema,
    answer: z.literal('carrierHasIt'),
    trackingNumber: carrierIdSchema.optional(),
    carrierParcelId: carrierIdSchema.optional(),
  }),
  byHandSchema.refine(({ areGoodsBack, wereBackAtCount }) => areGoodsBack || wereBackAtCount === undefined),
]);

/** A parsed answer about a parcel in doubt. */
export type SettleDoubtRequest = z.output<typeof settleDoubtRequestSchema>;
/** A parsed dispatch request. */
export type DispatchRequest = z.output<typeof dispatchRequestSchema>;
/** Units of one item of an order at one stock location. */
export type UnitsAtLocation = z.output<typeof unitsAtLocationSchema>;
/** One refused order of a dispatch. */
export type DispatchFailure = z.output<typeof dispatchFailureSchema>;
/** The answer of a dispatch preflight. */
export type DispatchPreflightResult = z.output<typeof dispatchPreflightResultSchema>;
/** The answer of a dispatch request. */
export type DispatchStartResult = z.output<typeof dispatchStartResultSchema>;
/** The per-order results of a batch. */
export type DispatchBatchResult = z.output<typeof dispatchBatchResultSchema>;
/** A parsed account creation. */
export type CarrierAccountCreate = z.output<typeof carrierAccountCreateSchema>;
/** A parsed account edit. */
export type CarrierAccountUpdate = z.output<typeof carrierAccountUpdateSchema>;
/** Parsed refund rates. */
export type CarrierRefundRates = z.output<typeof carrierRefundRatesSchema>;
/** A parsed per-order carrier change. */
export type OrderCarrierUpdate = z.output<typeof orderCarrierUpdateSchema>;
