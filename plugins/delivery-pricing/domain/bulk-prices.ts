import { MAX_DELIVERY_PRICE, PERCENT_BASE, type PriceAdjustmentKind, roundHalfUp, type WilayaCode } from '@cod/shared';
import { isEmptyCommuneRow, sameCommuneRow } from './commune-rows';
import type { CommuneRateRow, WilayaRateRow } from './fee-group';
import { communeOverrideOf, wilayaOverrideOf } from './override-rules';
import type { CommuneRowsChange } from './ports/fee-group-repository.port';

/** One "Raise/lower by…" (D3140): by whole DZD or a whole percent, on the home and/or the desk price. */
export interface PriceChange {
  readonly kind: PriceAdjustmentKind;
  readonly value: number;
  readonly home: boolean;
  readonly desk: boolean;
}

/** The prices "Set price for all communes" gives (D3140): absent = as stored, `null` = clear the override. */
export interface CommunePrices {
  readonly homePrice?: number | null;
  readonly deskPrice?: number | null;
}

const clampPrice = (price: number): number => Math.min(Math.max(price, 0), MAX_DELIVERY_PRICE);

/**
 * `price` moved by the change, in whole DZD: a percent is rounded half up (ADR 0004, `roundHalfUp`), and the result
 * is clamped to 0–`MAX_DELIVERY_PRICE`, so a cut never goes negative and a raise never passes the column bound.
 */
export function adjustedPrice(price: number, change: Pick<PriceChange, 'kind' | 'value'>): number {
  const moved =
    change.kind === 'amount'
      ? price + change.value
      : roundHalfUp((price * (PERCENT_BASE + change.value)) / PERCENT_BASE);
  return clampPrice(moved);
}

/**
 * A wilaya's override after the change: the merchant's own stays one wherever it lands, or a carrier's commune price
 * would apply instead (issue 359); a base moved onto itself stores none (D3107).
 */
function movedWilayaOverride(base: number, override: number | null, change: PriceChange): number | null {
  const moved = adjustedPrice(override ?? base, change);
  return override === null ? wilayaOverrideOf(base, moved, null) : moved;
}

/**
 * The selected wilaya rows with their effective prices (override ?? base) moved, stored as overrides of the kept base.
 * Bases and switches are never written; rows outside the selection, and selected rows the change leaves as they are,
 * are not answered, so the caller writes only what changed.
 */
export function adjustPrices(
  rows: readonly WilayaRateRow[],
  selection: ReadonlySet<WilayaCode>,
  change: PriceChange,
): WilayaRateRow[] {
  return rows
    .filter((row) => selection.has(row.provinceCode))
    .flatMap((row) => {
      const moved: WilayaRateRow = {
        ...row,
        overrideHome: change.home ? movedWilayaOverride(row.baseHome, row.overrideHome, change) : row.overrideHome,
        overrideDesk: change.desk ? movedWilayaOverride(row.baseDesk, row.overrideDesk, change) : row.overrideDesk,
      };
      const unchanged = moved.overrideHome === row.overrideHome && moved.overrideDesk === row.overrideDesk;
      return unchanged ? [] : [moved];
    });
}

/**
 * A commune's override after the change. What moves is the price the buyer pays there: the merchant's own, which stays
 * an override wherever it lands, else the carrier's base unless the merchant's wilaya price already beats it (issue
 * 359). Under a moved wilaya price a moved base is stored even when it equals itself, or the wilaya's would apply.
 */
function movedCommuneOverride(
  base: number | null,
  override: number | null,
  wilaya: { readonly base: number; readonly override: number | null },
  change: PriceChange,
): number | null {
  if (override !== null) return adjustedPrice(override, change);
  if (base === null || wilaya.override !== null) return null;
  const moved = adjustedPrice(base, change);
  return movedWilayaOverride(wilaya.base, null, change) === null ? communeOverrideOf(base, moved, null) : moved;
}

/**
 * With "include communes", the commune rows of the selected wilayas that a buyer pays by, moved like their wilaya.
 * `wilayas` are the rows as they were before the change. Only changed rows are answered.
 */
export function adjustCommunePrices(
  rows: readonly CommuneRateRow[],
  wilayas: readonly WilayaRateRow[],
  selection: ReadonlySet<WilayaCode>,
  change: PriceChange,
): CommuneRateRow[] {
  const byCode = new Map(wilayas.map((wilaya) => [wilaya.provinceCode, wilaya]));
  return rows.flatMap((row) => {
    const wilaya = byCode.get(row.provinceCode);
    if (wilaya === undefined || !selection.has(row.provinceCode)) return [];
    const home = { base: wilaya.baseHome, override: wilaya.overrideHome };
    const desk = { base: wilaya.baseDesk, override: wilaya.overrideDesk };
    const moved: CommuneRateRow = {
      ...row,
      overrideHome: change.home ? movedCommuneOverride(row.baseHome, row.overrideHome, home, change) : row.overrideHome,
      overrideDesk: change.desk ? movedCommuneOverride(row.baseDesk, row.overrideDesk, desk, change) : row.overrideDesk,
    };
    return sameCommuneRow(moved, row) ? [] : [moved];
  });
}

/** The override a commune price ends with: the stored one when no price is asked, else the asked one over `base`. */
const priceOverride = (base: number | null, stored: number | null, asked: number | null | undefined): number | null =>
  asked === undefined ? stored : communeOverrideOf(base, asked, stored);

/** One commune with the asked prices: bases and switches as stored, an absent price keeping its stored override. */
function communeWithPrices(
  codeOns: number,
  provinceCode: WilayaCode,
  stored: CommuneRateRow | undefined,
  prices: CommunePrices,
): CommuneRateRow {
  const own: CommuneRateRow = stored ?? {
    codeOns,
    provinceCode,
    baseHome: null,
    baseDesk: null,
    overrideHome: null,
    overrideDesk: null,
    deliveryEnabled: null,
    deskEnabled: null,
  };
  return {
    ...own,
    codeOns,
    provinceCode,
    overrideHome: priceOverride(own.baseHome, own.overrideHome, prices.homePrice),
    overrideDesk: priceOverride(own.baseDesk, own.overrideDesk, prices.deskPrice),
  };
}

/**
 * "Set price for all communes" of a wilaya (D3140): every commune of `towns` (geo's `TownDirectory`) takes the asked
 * prices. A row left empty goes, an unchanged one is not rewritten; bases and switches are never written.
 */
export function setCommunePrices(
  towns: readonly number[],
  provinceCode: WilayaCode,
  stored: readonly CommuneRateRow[],
  prices: CommunePrices,
): CommuneRowsChange {
  const byCommune = new Map(stored.map((row) => [row.codeOns, row]));
  const upserts: CommuneRateRow[] = [];
  const removals: number[] = [];
  for (const codeOns of towns) {
    const current = byCommune.get(codeOns);
    const next = communeWithPrices(codeOns, provinceCode, current, prices);
    if (isEmptyCommuneRow(next)) {
      if (current !== undefined) removals.push(codeOns);
    } else if (!sameCommuneRow(next, current)) upserts.push(next);
  }
  return { upserts, removals };
}
