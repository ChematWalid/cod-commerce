import { CARRIER_LIMITS, carrierIdSchema } from '@cod/shared';
import { z } from 'zod';
import { ANSWER_LIMITS, TOKEN_REFUSALS } from './constants';
import { lineOf } from './text';

const text = z.string().min(1).max(ANSWER_LIMITS.text);
const isOne = z.union([z.boolean(), z.literal([0, 1, '0', '1'])]).transform((flag) => Number(flag) === 1);

/** Counted before anything is read: the merchant chooses the server, and faults of a million entries fill the memory. */
const atMost = (max: number) =>
  z
    .unknown()
    .refine((found) => (Array.isArray(found) ? found.length : Object.keys(Object(found) as object).length) <= max);

/** An object of at most `max` entries. The carrier runs PHP, which writes an empty one as `[]`. */
const entriesOf = <T extends z.ZodType>(value: T, max: number) =>
  atMost(max).pipe(
    z.union([z.record(z.string(), value), z.tuple([]).transform((): Record<string, z.output<T>> => ({}))]),
  );

/** A list of places or prices: PHP writes one whose keys have gaps as an object keyed by index. */
const rowsOf = <T extends z.ZodType>(row: T) => {
  const listed = z.record(z.string(), row).transform((rows) => Object.values(rows));
  return atMost(ANSWER_LIMITS.rows).pipe(z.union([z.array(row), listed]));
};

/** `GET validate/token`. */
export const tokenAnswer = z.object({ success: z.boolean(), message: text.nullish() });

const loginRefusal = z.object({ success: z.literal(false), message: z.enum(TOKEN_REFUSALS) });

/** Whether a body says that the token does not work; any request may be answered so. */
export const isLoginRefused = (json: unknown): boolean => loginRefusal.safeParse(json).success;

/** The body of `valid/order` and `delete/order`; `error` is the carrier's own code. */
export const simpleAnswer = z.object({ success: z.boolean(), error: z.number().int().nullish() });

/** The answer of `POST create/orders`, one entry per reference; each entry is read by itself. */
export const createAnswer = z.object({ results: entriesOf(z.unknown(), ANSWER_LIMITS.parcels) });

/** Messages by refused field; the messages may quote the buyer, so only the names are ever used. */
export const fieldErrors = entriesOf(z.array(text).max(ANSWER_LIMITS.errors), ANSWER_LIMITS.errors);

/** The body of a 422: the fields the carrier refused. */
export const fieldErrorAnswer = z.object({ errors: fieldErrors });

/** The carrier's own status word as one safe line, `en_livraison` as "en livraison": it is shown to the merchant. */
export const statusWord = z
  .string()
  .max(ANSWER_LIMITS.text)
  .transform((word) => lineOf(word.replaceAll('_', ' '), CARRIER_LIMITS.detailMax))
  .refine((word) => word !== '');

/** `GET get/orders/status`, one entry per tracking number; `eventsOf` reads each by itself. */
export const statusAnswer = z.object({ data: entriesOf(z.unknown(), ANSWER_LIMITS.parcels) });

/**
 * One page of `GET get/orders`. A row we cannot read could be the one looked for, so it spoils the page; a
 * reference written as a number has lost digits, so it is unreadable too.
 */
export const ordersPage = z.object({
  current_page: z.number().int().positive(),
  last_page: z.number().int().positive(),
  total: z.number().int().min(0),
  data: z
    .array(
      z.object({
        tracking: carrierIdSchema,
        reference: z.string().max(ANSWER_LIMITS.text).nullable(),
        status: statusWord,
      }),
    )
    .max(ANSWER_LIMITS.parcels),
});
/** One parcel as the carrier lists it. */
export type CarrierParcelRow = z.output<typeof ordersPage>['data'][number];

/** `GET get/wilayas`: only the wilayas the carrier serves; the id is the official wilaya number. */
export const wilayaList = rowsOf(z.object({ wilaya_id: z.number().int(), wilaya_name: text }));
/** One wilaya as the carrier lists it. */
export type CarrierWilaya = z.output<typeof wilayaList>[number];

/** `GET get/communes?wilaya_id=`; without a readable postal code the commune is still usable. */
export const communeList = rowsOf(
  z.object({
    nom: text,
    wilaya_id: z.number().int(),
    code_postal: z.string().regex(/^\d+$/).max(ANSWER_LIMITS.shortText).nullable().catch(null),
    has_stop_desk: isOne,
    is_active: isOne,
  }),
);
/** One commune as the carrier lists it. */
export type CarrierCommune = z.output<typeof communeList>[number];

/** Read as NaN when it is neither text nor a number, so one bad price does not hide the others. */
const price = z.union([z.string().max(ANSWER_LIMITS.shortText), z.number(), z.null()]).catch(Number.NaN);

/** `GET get/fees`; only the prices of deliveries are read. */
export const feesAnswer = z.object({
  livraison: rowsOf(z.object({ wilaya_id: z.number().int(), tarif: price, tarif_stopdesk: price })),
});
/** The carrier's fee table. */
export type FeesAnswer = z.output<typeof feesAnswer>;
