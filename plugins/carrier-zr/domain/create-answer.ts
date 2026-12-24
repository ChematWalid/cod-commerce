import { carrierIdSchema } from '@cod/shared';
import { z } from 'zod';
import { REJECTION_DETAILS } from './constants';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_MULTI_STATUS = 207;
const HTTP_BAD_REQUEST = 400;
/** The statuses `POST /parcels/bulk` lists its parcels with: all made, some made, none made. */
const BULK_STATUSES = [HTTP_OK, HTTP_CREATED, HTTP_MULTI_STATUS, HTTP_BAD_REQUEST];

const entries = z.array(z.unknown());
const maybeEntries = entries.nullish().transform((list) => list ?? []);
/** Either list may be left out when it is empty; an answer with neither says nothing. */
const bulkAnswer = z.union([
  z.object({ successes: entries, failures: maybeEntries }),
  z.object({ successes: maybeEntries, failures: entries }),
]);
/** The carrier's lists of made and refused parcels; each entry is read by itself. */
export type BulkAnswer = z.output<typeof bulkAnswer>;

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
  | { readonly kind: 'accepted'; readonly id: string | null; readonly trackingNumber: string }
  | { readonly kind: 'refused'; readonly detail: string }
  /** The carrier already has a parcel under this reference. */
  | { readonly kind: 'duplicate' }
  | { readonly kind: 'unclear' };

const named = z.object({ externalId: z.string() });
/** The number is all we need to follow the parcel; its id can be read from it. */
const made = z.object({ parcelId: z.guid().nullish().catch(null), trackingNumber: carrierIdSchema });
const failure = z.object({ errorCode: z.string() });

const entriesOf = (entries: readonly unknown[], reference: string): unknown[] =>
  entries.filter((entry) => named.safeParse(entry).data?.externalId === reference);

/** What one of the carrier's codes says, of a parcel or of the whole request. */
export function verdictOfCode(code: string | null): Exclude<CreateVerdict, { kind: 'accepted' }> {
  if (code === DUPLICATE_CODE) return { kind: 'duplicate' };
  const detail = REFUSAL_CODES.get(code ?? '');
  return detail === undefined ? { kind: 'unclear' } : { kind: 'refused', detail };
}

/** What the carrier says of the parcel `reference`. */
export function verdictOf({ successes, failures }: BulkAnswer, reference: string): CreateVerdict {
  const yes = entriesOf(successes, reference);
  const no = entriesOf(failures, reference);
  if (yes.length + no.length !== 1) return { kind: 'unclear' };
  const { data: parcel } = made.safeParse(yes[0]);
  if (parcel !== undefined)
    return { kind: 'accepted', id: parcel.parcelId ?? null, trackingNumber: parcel.trackingNumber };
  return verdictOfCode(failure.safeParse(no[0]).data?.errorCode ?? null);
}

/** `POST /parcels/exchange`: it names the new parcel, without its tracking number. */
export const exchangeAnswer = z.object({ newParcelId: z.guid() });
