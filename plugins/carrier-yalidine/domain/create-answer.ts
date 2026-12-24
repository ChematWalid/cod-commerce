import { carrierIdSchema } from '@cod/shared';
import { z } from 'zod';

/** The answer of `POST /parcels/`, one entry per `order_id`; each entry is read by itself. */
export const createAnswer = z.record(z.string(), z.unknown());

/**
 * What one entry says. `namesParcel`: a refusal that carries a tracking number contradicts itself. What we cannot read
 * may be a yes, so it is `unclear` and the parcel counts as possibly created.
 */
export type CreateVerdict =
  | { readonly kind: 'accepted'; readonly trackingNumber: string }
  | { readonly kind: 'refused'; readonly namesParcel: boolean }
  | { readonly kind: 'unclear' };

const yes = z.object({ success: z.literal(true), tracking: carrierIdSchema });
const no = z.object({ success: z.literal(false), tracking: z.string().nullish() });

/** What the carrier says of the parcel `reference`. */
export function verdictOf(answer: z.output<typeof createAnswer>, reference: string): CreateVerdict {
  const entry = Object.hasOwn(answer, reference) ? answer[reference] : undefined;
  const accepted = yes.safeParse(entry);
  if (accepted.success) return { kind: 'accepted', trackingNumber: accepted.data.tracking };
  const refused = no.safeParse(entry);
  return refused.success ? { kind: 'refused', namesParcel: Boolean(refused.data.tracking) } : { kind: 'unclear' };
}
