import {
  normalizeForSearch,
  type ProcessReturnBody,
  type ReturnResultLine,
  type ReturnRow,
  toSnowflake,
} from '@cod/shared';

/** How the screen names a return: its order's number. */
export const numberOf = (row: ReturnRow): string => row.orderNumber ?? row.codOrderId;

/** The units of one variant the dialog asks about; the server's rows name each variant once. */
export type ExpectedProduct = Pick<ReturnRow['items'][number], 'variantId' | 'label' | 'packs' | 'quantity'>;

/** What staff say of one variant; anything not said is back to stock. */
export interface Arrival {
  readonly damaged: number;
  readonly missing: number;
}

export type Draft = Readonly<Record<string, Arrival>>;

const NOTHING_WRONG: Arrival = { damaged: 0, missing: 0 };

/** A leading zero is what the field held before the key. */
const LEADING_ZERO = /^0(?=\d)/;
const DIGITS_ONLY = /^\d*$/;

/**
 * The whole number typed, Arabic-Indic digits included, held at `max`; `clamped` when it had to be. The field keeps what
 * it had for `'too-long'`, more digits than `max` has, and for `null`, text that is no number, as a scanned code.
 */
export function countOf(text: string, max: number): { value: number; clamped: boolean } | 'too-long' | null {
  const digits = normalizeForSearch(text).replace(LEADING_ZERO, '');
  if (!DIGITS_ONLY.test(digits)) return null;
  if (digits.length > String(max).length) return 'too-long';
  const typed = Number(digits);
  return { value: Math.min(typed, max), clamped: typed > max };
}

export const arrivalOf = (draft: Draft, variantId: string): Arrival => draft[variantId] ?? NOTHING_WRONG;

/** Damaged units are among those that arrived. */
export function setDamaged(draft: Draft, { variantId, quantity }: ExpectedProduct, damaged: number): Draft {
  const { missing } = arrivalOf(draft, variantId);
  return { ...draft, [variantId]: { missing, damaged: Math.min(damaged, quantity - missing) } };
}

export function setMissing(draft: Draft, { variantId, quantity }: ExpectedProduct, missing: number): Draft {
  const held = Math.min(missing, quantity);
  const damaged = Math.min(arrivalOf(draft, variantId).damaged, quantity - held);
  return { ...draft, [variantId]: { missing: held, damaged } };
}

/** Where the units would go, as the server will split them (D5302). */
export function splitTotalsOf(products: readonly ExpectedProduct[], draft: Draft) {
  let restock = 0;
  let damaged = 0;
  let missing = 0;
  for (const { variantId, quantity } of products) {
    const arrival = arrivalOf(draft, variantId);
    damaged += arrival.damaged;
    missing += arrival.missing;
    restock += quantity - arrival.damaged - arrival.missing;
  }
  return { restock, damaged, missing };
}

interface BodyExtras {
  readonly notes: string;
  /** Null: where the parcel left from. */
  readonly locationId: string | null;
}

export function bodyOf(
  products: readonly ExpectedProduct[],
  draft: Draft,
  { notes, locationId }: BodyExtras,
): ProcessReturnBody {
  const written = notes.trim();
  return {
    products: products.map(({ variantId, quantity }) => {
      const { damaged, missing } = arrivalOf(draft, variantId);
      return { variantId, totalQuantity: quantity - missing, damageQuantity: damaged };
    }),
    ...(written === '' ? {} : { notes: written }),
    ...(locationId === null ? {} : { locationId: toSnowflake(locationId) }),
  };
}

export type ResultLine = Pick<ReturnResultLine, 'variantId' | 'restockQty' | 'damagedQty' | 'missingQty' | 'short'> &
  Pick<ExpectedProduct, 'label' | 'packs'>;

/** A processed return's lines, each named as the item it was. */
export function resultOf({ items, result }: Pick<ReturnRow, 'items' | 'result'>): ResultLine[] {
  return (result ?? []).map(({ variantId, restockQty, damagedQty, missingQty, short }) => {
    const item = items.find((expected) => expected.variantId === variantId);
    const named = { variantId, label: item?.label ?? null, packs: item?.packs ?? [] };
    return { ...named, restockQty, damagedQty, missingQty, ...(short === undefined ? {} : { short }) };
  });
}
