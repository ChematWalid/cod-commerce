import { carrierIdSchema } from '@cod/shared';
import { z } from 'zod';

/** The JSON of a body, or undefined, which no schema accepts, when it is not JSON. */
export function jsonOf(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    // Not JSON: the caller reports it as unreadable.
    return undefined;
  }
}

/** A whole list: one that has more would hide rows from us, so it is not accepted (API-SOURCE.md). */
export const listOf = <T extends z.ZodType>(row: T) =>
  z.object({ has_more: z.literal(false), total_data: z.number(), data: z.array(row) });

const isDeliverable = z.union([z.literal(0), z.literal(1)]).transform((flag) => flag === 1);

/** `GET /wilayas/`; the id is the official wilaya number. */
export const wilayaList = listOf(
  z.object({ id: z.number().int(), name: z.string().min(1), is_deliverable: isDeliverable }),
);
/** One wilaya as the carrier lists it. */
export type CarrierWilaya = z.output<typeof wilayaList>['data'][number];

/** `GET /communes/?wilaya_id=`. */
export const communeList = listOf(
  z.object({ name: z.string().min(1), wilaya_id: z.number().int(), is_deliverable: isDeliverable }),
);

/** `GET /centers/?wilaya_id=`. */
export const centerList = listOf(
  z.object({ center_id: z.number().int(), commune_name: z.string().min(1), wilaya_name: z.string().min(1) }),
);

/** `GET /parcels/`. */
export const parcelList = listOf(
  z.object({ order_id: z.string(), tracking: carrierIdSchema, last_status: z.string().min(1) }),
);
/** One parcel as the carrier lists it. */
export type CarrierParcelRow = z.output<typeof parcelList>['data'][number];

/** The same rows, read for their label; its address is checked before use. */
export const labelList = listOf(z.object({ tracking: carrierIdSchema, label: z.unknown().optional() }));

/** `DELETE /parcels/{tracking}`. */
export const deleteAnswer = z.array(z.object({ tracking: z.string(), deleted: z.boolean() }));

/** `GET /fees/`; each price is checked by itself, so one bad price does not hide the others. */
export const feesAnswer = z.object({
  per_commune: z.record(
    z.string(),
    z.object({ commune_name: z.string().min(1), express_home: z.unknown(), express_desk: z.unknown() }),
  ),
});
/** The fee table of one wilaya. */
export type FeesAnswer = z.output<typeof feesAnswer>;
