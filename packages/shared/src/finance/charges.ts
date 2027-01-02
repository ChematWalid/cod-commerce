import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { amountOrNoneSchema, amountSchema, noteSchema, once, pageFields } from './fields';
import type { MemberNamesView } from './members';

export const CARRIER_CHARGE_KINDS = [
  'return-fee',
  'fee-correction',
  'fee-reversed',
  'payout-owed-back',
  'payout-owed-back-correction',
  'compensation-returned',
  'compensation-correction',
  'settled-by-collection',
  'paid-in-cash',
  'undo',
] as const;
export type CarrierChargeKind = (typeof CARRIER_CHARGE_KINDS)[number];

export const chargesQuerySchema = z.strictObject(pageFields);

export const chargePaymentBodySchema = z.strictObject({
  walletId: idSchema,
  amount: amountSchema,
  note: noteSchema.optional(),
  ...once,
});

/** `amount` is what the carrier really billed for the return or asks back of a payout, 0 when it is nothing. */
export const chargeCorrectionBodySchema = z.strictObject({ amount: amountOrNoneSchema, note: noteSchema, ...once });

export const chargeUndoBodySchema = z.strictObject({ note: noteSchema, ...once });

/** One entry of what a carrier charges; `amount` is signed, in whole DZD: above 0 you owe the carrier more. */
export interface CarrierChargeView {
  readonly id: string;
  readonly occurredAt: string;
  readonly kind: CarrierChargeKind;
  readonly amount: number;
  readonly storeId: string | null;
  readonly codOrderId: string | null;
  readonly parcelId: string | null;
  /** The entry a correction, a reversal or an undo is about. */
  readonly aboutEntryId: string | null;
  readonly actorId: string | null;
  readonly note: string | null;
}

export interface CarrierChargesView {
  readonly rows: readonly CarrierChargeView[];
  readonly nextCursor: string | null;
  /** What you owe the carrier, as decimal text; below 0 the carrier owes you. */
  readonly open: string;
  readonly members: MemberNamesView;
}
