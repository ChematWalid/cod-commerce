import { type CarrierRejection, carrierIdSchema } from '@cod/shared';
import { z } from 'zod';
import { type createAnswer, fieldErrors } from './answers';
import { ERROR_CODES } from './constants';

/**
 * What one entry says. A refusal that is not `isSure` may hide a parcel that exists, so it is looked up before it is
 * believed. What we cannot read may be a yes, so it is `unclear` and the parcel counts as possibly created.
 */
export type CreateVerdict =
  | { readonly kind: 'accepted'; readonly trackingNumber: string }
  | { readonly kind: 'refused'; readonly reason: CarrierRejection; readonly isSure: boolean }
  | { readonly kind: 'unclear' };

// The number alone proves the parcel, unless the entry also says something we do not read as a yes.
const yes = z.union([
  z.object({ success: z.literal(true), tracking: carrierIdSchema }),
  z.strictObject({ tracking: carrierIdSchema }),
]);
const no = z.object({ success: z.literal(false), error: z.unknown().optional(), tracking: z.unknown().optional() });

/** The fields with a reason of their own, the first refused one wins. */
const REASON_OF_FIELD: readonly (readonly [field: string, reason: CarrierRejection])[] = [
  ['telephone', 'wrongPhone'],
  ['code_wilaya', 'provinceUnavailable'],
  ['commune', 'townUnavailable'],
];
const entrySchema = z.record(z.string(), z.unknown());

function refusalOf({ error, tracking }: z.output<typeof no>): CreateVerdict {
  if (tracking) return { kind: 'unclear' };
  const isNotServed = error === ERROR_CODES.wilayaNotServed;
  return {
    kind: 'refused',
    reason: isNotServed ? 'provinceUnavailable' : 'carrierRejected',
    isSure: isNotServed,
  };
}

function fieldRefusalOf(entry: unknown): CreateVerdict {
  const { tracking, ...messages } = entrySchema.safeParse(entry).data ?? {};
  const fields = Object.keys(fieldErrors.safeParse(messages).data ?? {});
  if (fields.length === 0) return { kind: 'unclear' };
  const [, reason = 'carrierRejected'] = REASON_OF_FIELD.find(([field]) => fields.includes(field)) ?? [];
  // A refused reference may be one the carrier already has a parcel under.
  return { kind: 'refused', reason, isSure: !tracking && !fields.includes('reference') };
}

/** What the carrier says of the parcel `reference`; its own words are left out, since they may quote the buyer. */
export function verdictOf({ results }: z.output<typeof createAnswer>, reference: string): CreateVerdict {
  const entry = Object.hasOwn(results, reference) ? results[reference] : undefined;
  const accepted = yes.safeParse(entry);
  if (accepted.success) return { kind: 'accepted', trackingNumber: accepted.data.tracking };
  const refused = no.safeParse(entry);
  return refused.success ? refusalOf(refused.data) : fieldRefusalOf(entry);
}
