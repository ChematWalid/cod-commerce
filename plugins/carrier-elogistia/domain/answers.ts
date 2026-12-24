import { carrierIdSchema } from '@cod/shared';
import { z } from 'zod';

/** A number the carrier writes as a number in one answer and as a text in another. */
const numeric = z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]);

/** A tracking number as the documents show them; a sentence in its place is no number. */
const trackingNumber = carrierIdSchema.refine((value) => /^[\w-]+$/.test(value));

/** A list whose rows are read one by one, so a bad row hides no other; one without any readable row is no list. */
const listOf = <T extends z.ZodType>(row: T) =>
  z.object({ body: z.array(z.unknown()) }).transform(({ body }, context) => {
    const rows = body.map((entry) => row.safeParse(entry)).flatMap(({ data }) => (data === undefined ? [] : [data]));
    if (rows.length === 0 && body.length > 0) context.addIssue({ code: 'custom', message: 'no readable row' });
    return { rows, unreadable: body.length - rows.length };
  });

/** `insertCommande`: the tracking number is the value of `success`; an answer that names no fee is still a yes. */
export const createAnswer = z.object({ success: trackingNumber, 'Frais de livraison': z.unknown().optional() });

/** Whether the carrier put a fee of its own on a parcel sent with none: the buyer might then be asked for more (D5700). */
export const addsFee = ({ 'Frais de livraison': fee }: z.output<typeof createAnswer>): boolean =>
  fee !== undefined && fee !== null && Number(fee) !== 0;

/**
 * The one refusal known to come before a parcel is made, by a third-party source; the documents describe none. Any other
 * error leaves the parcel possibly created (D5709).
 */
export const missingParameter = z.object({ error: z.string().startsWith('Missing parameter') });

/** `getMunicipalities`, for one wilaya. */
export const communeList = listOf(z.object({ name: z.string().min(1), wilaya: numeric }));

/** `getAgences`, every desk; it gives no id. */
export const deskList = listOf(z.object({ 'Code wilaya': numeric, Commune: z.string().min(1) }));

/** `getShippingCost`; each price is checked by itself, so one bad price does not hide the others. */
export const feeList = listOf(
  z.object({ wilayaID: numeric, home: z.unknown().optional(), stopdesk: z.unknown().optional() }),
);
/** The prices of one wilaya. */
export type WilayaFee = z.output<typeof feeList>['rows'][number];

/** `updateOrdersStatus`; the key is the carrier's own spelling. */
export const statusChange = z.object({
  success: z.literal(true),
  tracking: z.string(),
  new_statue: z.object({ label: z.string() }),
});

/** `getOrders` for one tracking number. */
export const orderDetails = listOf(z.object({ Tracking: z.string(), Status: z.string() }));

/** One step of a parcel's history; the carrier's `logtext` is wrongly encoded, so it is not read. */
export const historyStep = z.object({
  Statut: z.string(),
  Date: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
});

/** `getManyTracking`; each parcel and each step is read by itself. */
export const historyList = z.array(z.unknown());
/** The history of one parcel. */
export const parcelHistory = z.object({ tracking: z.string().min(1), historique: z.array(z.unknown()) });
