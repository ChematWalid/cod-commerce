import { carrierIdSchema } from '@cod/shared';
import { z } from 'zod';
import { REJECTION_DETAILS } from './constants';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_MULTI_STATUS = 207;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
/** The statuses `POST /parcels/bulk` lists its parcels with: all made, some made, none made. */
const BULK_STATUSES = [HTTP_OK, HTTP_CREATED, HTTP_MULTI_STATUS, HTTP_BAD_REQUEST];
/** The statuses that can say no: a bad request, something not found, a conflict, a rule not met. */
const REFUSALS = [HTTP_BAD_REQUEST, HTTP_NOT_FOUND, HTTP_CONFLICT, HTTP_UNPROCESSABLE];

const bulkAnswer = z.object({ successes: z.array(z.unknown()), failures: z.array(z.unknown()) });
/** The carrier's lists of made and refused parcels; each entry is read by itself. */
export type BulkAnswer = z.output<typeof bulkAnswer>;

const problem = z.object({ title: z.string().min(1), status: z.number().int() });

/** Whether an answer is the carrier's own "no" (problem details of that status), not a page of something in between. */
export const isRefusal = (status: number, json: unknown): boolean =>
  REFUSALS.includes(status) && problem.safeParse(json).data?.status === status;

/** The lists of a bulk create, or null when the answer has none. */
export const bulkAnswerOf = (status: number, json: unknown): BulkAnswer | null =>
  BULK_STATUSES.includes(status) ? (bulkAnswer.safeParse(json).data ?? null) : null;

/**
 * The documented codes that say nothing was made. `DatabaseError` and `UnexpectedError` do not say it, and neither does
 * a code we do not know.
 */
const REFUSAL_CODES: ReadonlyMap<string, string> = new Map([
  ['General.Validation', REJECTION_DETAILS.refused],
  ['ParcelErrors.DeliveryPriceNotFound', REJECTION_DETAILS.noPrice],
  ['ParcelErrors.HubStockIdRequiredForWarehouseStockType', REJECTION_DETAILS.refused],
  ['ParcelErrors.HubStockIdMustBeAStorageHub', REJECTION_DETAILS.refused],
  ['ParcelStateErrors.NotFound', REJECTION_DETAILS.refused],
  ['HubErrors.HubNotFound', REJECTION_DETAILS.refused],
  ['TerritoryErrors.NotFound', REJECTION_DETAILS.refused],
]);
const DUPLICATE_CODE = 'ParcelErrors.DuplicateExternalId';

/** What the answer says of one parcel. What is unclear may be a yes, so the parcel counts as possibly created. */
export type CreateVerdict =
  | { readonly kind: 'accepted'; readonly id: string; readonly trackingNumber: string }
  | { readonly kind: 'refused'; readonly detail: string }
  /** The carrier already has a parcel under this reference. */
  | { readonly kind: 'duplicate' }
  | { readonly kind: 'unclear' };

const named = z.object({ externalId: z.string() });
const made = z.object({ parcelId: z.guid(), trackingNumber: carrierIdSchema });
const failure = z.object({ errorCode: z.string() });

const entriesOf = (entries: readonly unknown[], reference: string): unknown[] =>
  entries.filter((entry) => named.safeParse(entry).data?.externalId === reference);

/** What the carrier says of the parcel `reference`. */
export function verdictOf({ successes, failures }: BulkAnswer, reference: string): CreateVerdict {
  const yes = entriesOf(successes, reference);
  const no = entriesOf(failures, reference);
  if (yes.length + no.length !== 1) return { kind: 'unclear' };
  const { data: parcel } = made.safeParse(yes[0]);
  if (parcel !== undefined) return { kind: 'accepted', id: parcel.parcelId, trackingNumber: parcel.trackingNumber };
  const code = failure.safeParse(no[0]).data?.errorCode ?? '';
  if (code === DUPLICATE_CODE) return { kind: 'duplicate' };
  const detail = REFUSAL_CODES.get(code);
  return detail === undefined ? { kind: 'unclear' } : { kind: 'refused', detail };
}

/** `POST /parcels/exchange`: it names the new parcel, without its tracking number. */
export const exchangeAnswer = z.object({ newParcelId: z.guid() });
