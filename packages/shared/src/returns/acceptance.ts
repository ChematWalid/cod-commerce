import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { returnedUnitIdOf, RETURN_ITEMS_MAX } from './api';

export const ACCEPTANCE_REASON_MAX = 500;
const REVERSED_RETURNS_MAX = 50;

const allDifferent = (values: readonly string[]): boolean => new Set(values).size === values.length;

const keptUnitsSchema = z
  .array(z.strictObject({ itemId: idSchema, componentId: idSchema.nullable(), quantity: z.int().min(0) }))
  .max(RETURN_ITEMS_MAX)
  .refine((kept) => allDifferent(kept.map(returnedUnitIdOf)), { message: 'duplicate units' });
const reasonSchema = z.string().trim().min(1).max(ACCEPTANCE_REASON_MAX);
const reversedReturnsSchema = z
  .array(idSchema)
  .min(1)
  .max(REVERSED_RETURNS_MAX)
  .refine(allDifferent, { message: 'duplicate ids' });

/** How many units of one line, or of one product of a pack, the buyer kept. */
export type KeptUnits = z.output<typeof keptUnitsSchema>[number];

export const acceptanceQuoteBodySchema = z.strictObject({ kept: keptUnitsSchema });
export type AcceptanceQuoteBody = z.output<typeof acceptanceQuoteBodySchema>;

/**
 * What the buyer kept of an order and the cash the courier took, delivery included. `kept` is empty for a parcel that
 * came back, `cash` absent for an exchange, and `seen` the {@link AcceptanceForm.version} the member saw.
 */
export const recordAcceptanceBodySchema = z.strictObject({
  kept: keptUnitsSchema,
  cash: z.int().min(0).optional(),
  seen: idSchema.nullable(),
  reason: reasonSchema.optional(),
  reverseReturnIds: reversedReturnsSchema.optional(),
});
export type RecordAcceptanceBody = z.output<typeof recordAcceptanceBodySchema>;

export const clearAcceptanceBodySchema = z.strictObject({
  seen: idSchema,
  reason: reasonSchema,
  reverseReturnIds: reversedReturnsSchema.optional(),
});
export type ClearAcceptanceBody = z.output<typeof clearAcceptanceBodySchema>;

/** Why what the buyer kept cannot be recorded now; `not-now` hides from who may not see payouts that the order is in one. */
export const ACCEPTANCE_BLOCKS = [
  'not-delivered',
  'parcel-travelling',
  'in-progress',
  'exchanged',
  'collected',
  'not-now',
] as const;
export type AcceptanceBlock = (typeof ACCEPTANCE_BLOCKS)[number];

/** The stable codes that refuse an acceptance, beside one per {@link ACCEPTANCE_BLOCKS}. */
export const ACCEPTANCE_ERROR_CODES = {
  /** The member lacks the permission this one step needs (403). */
  FORBIDDEN: 'returns.acceptance-forbidden',
  /** Everything was kept: that is no partly accepted order (422). */
  EVERYTHING: 'returns.acceptance-everything',
  /** Nothing was kept: the parcel came back (422). */
  NOTHING: 'returns.acceptance-nothing',
  /** Not every unit of the order once, or more kept than ordered (422). */
  UNITS: 'returns.acceptance-units',
  /** No cash, more than the total, or cash typed on an exchange (422). */
  CASH: 'returns.acceptance-cash',
  /** Changing what stands needs a reason (422). */
  REASON: 'returns.acceptance-reason',
  /** Somebody changed it since the member saw it (409). */
  CHANGED: 'returns.acceptance-changed',
  /** Goods already processed say otherwise; the answer names their returns (409). */
  CONTRADICTED: 'returns.acceptance-contradicted',
} as const;

export type AcceptanceBlockCode = `returns.acceptance-${AcceptanceBlock}`;
export const acceptanceBlockCodeOf = (block: AcceptanceBlock): AcceptanceBlockCode => `returns.acceptance-${block}`;

/** One line of an order, or one product of a pack. Labels are null for a variant deleted since. */
export interface AcceptanceUnit {
  readonly itemId: string;
  readonly componentId: string | null;
  readonly label: string | null;
  readonly packLabel: string | null;
  readonly ordered: number;
  readonly kept: number;
}

/** What `GET /orders/:id/acceptance` answers; amounts are whole DZD. */
export interface AcceptanceForm {
  readonly blocked: AcceptanceBlock | null;
  /** Blocked for every answer but one: that the buyer kept and paid for everything, which changes no amount. */
  readonly onlyEverything: boolean;
  /** `cash-only`: the parcel came back, so nothing was kept and only what the buyer paid is asked. */
  readonly asks: 'kept-units' | 'cash-only';
  readonly acceptanceId: string | null;
  /** The last change of the acceptance, its undoing included; null when there never was one. */
  readonly version: string | null;
  readonly isExchange: boolean;
  /** The cash recorded; null while nothing stands. */
  readonly cash: number | null;
  readonly total: number;
  readonly shipping: number;
  readonly units: readonly AcceptanceUnit[];
}

/** What the kept units and the delivery come to, and how much of it is cash or owed back on an exchange. */
export interface AcceptanceQuote {
  readonly expected: number;
  readonly collect: number;
  readonly owed: number;
}

export interface RecordedAcceptance {
  readonly acceptanceId: string | null;
  readonly version: string | null;
  /** The open return of the refused units; null when none is coming back. */
  readonly refusedReturnId: string | null;
}
