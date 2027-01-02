import { type CarrierRate, isWilayaCode, MAX_DELIVERY_PRICE } from '@cod/shared';
import { isEmptyCommuneRow } from './commune-rows';
import type { CommuneRateRow, WilayaRateRow } from './fee-group';
import type { CommuneRowsChange } from './ports/fee-group-repository.port';

export type { CarrierRate };

export interface CarrierPriceMerge {
  readonly rates: readonly WilayaRateRow[];
  readonly communeChange: CommuneRowsChange;
}

/** A carrier rate of one commune. */
type CommuneCarrierRate = CarrierRate & { readonly codeOns: number };

const isCommuneRate = (rate: CarrierRate): rate is CommuneCarrierRate => rate.codeOns !== null;
const isPrice = (value: number): boolean => Number.isInteger(value) && value >= 0 && value <= MAX_DELIVERY_PRICE;
const isCommuneCode = (value: number): boolean => Number.isInteger(value) && value > 0;
const keyOf = (rate: CarrierRate): string =>
  rate.codeOns === null ? `w${rate.provinceCode}` : `c${String(rate.codeOns)}`;

/** Why a carrier's rates cannot be merged (a bad price, wilaya or commune code, a key named twice), or `null`. */
export function carrierRatesProblem(rates: readonly CarrierRate[]): string | null {
  const seen = new Set<string>();
  for (const rate of rates) {
    if (!isWilayaCode(rate.provinceCode)) return 'unknown wilaya';
    if (rate.codeOns !== null && !isCommuneCode(rate.codeOns)) return 'malformed commune code';
    if (!isPrice(rate.home) || !isPrice(rate.desk)) return 'price out of range';
    if (seen.has(keyOf(rate))) return 'rate named twice';
    seen.add(keyOf(rate));
  }
  return null;
}

/** A commune with the carrier's bases: the stored row's overrides and switches stay; a new row has only bases. */
function communeWithBases(stored: CommuneRateRow | undefined, rate: CommuneCarrierRate): CommuneRateRow {
  return {
    codeOns: rate.codeOns,
    provinceCode: rate.provinceCode,
    overrideHome: stored?.overrideHome ?? null,
    overrideDesk: stored?.overrideDesk ?? null,
    deliveryEnabled: stored?.deliveryEnabled ?? null,
    deskEnabled: stored?.deskEnabled ?? null,
    baseHome: rate.home,
    baseDesk: rate.desk,
  };
}

const hasCarrierPrice = (row: CommuneRateRow): boolean => row.baseHome !== null || row.baseDesk !== null;

export function withoutCarrierPrices(rows: readonly CommuneRateRow[]): CommuneRowsChange {
  const cleared = rows.filter(hasCarrierPrice).map((row) => ({ ...row, baseHome: null, baseDesk: null }));
  return {
    upserts: cleared.filter((row) => !isEmptyCommuneRow(row)),
    removals: cleared.filter(isEmptyCommuneRow).map((row) => row.codeOns),
  };
}

function wilayasWithCarrierPrices(
  rows: readonly WilayaRateRow[],
  carrierRates: readonly CarrierRate[],
): WilayaRateRow[] {
  const wilayaRates = new Map(
    carrierRates.filter((rate) => !isCommuneRate(rate)).map((rate) => [rate.provinceCode, rate]),
  );
  return rows.flatMap((row) => {
    const rate = wilayaRates.get(row.provinceCode);
    if (rate === undefined || (row.baseHome === rate.home && row.baseDesk === rate.desk)) return [];
    return [{ ...row, baseHome: rate.home, baseDesk: rate.desk }];
  });
}

function communesWithCarrierPrices(
  communeRows: readonly CommuneRateRow[],
  carrierRates: readonly CarrierRate[],
): CommuneRowsChange {
  const stored = new Map(communeRows.map((row) => [row.codeOns, row]));
  const communeRates = carrierRates.filter(isCommuneRate);
  const named = new Set(communeRates.map((rate) => rate.codeOns));
  const answeredWilayas = new Set(carrierRates.map((rate) => rate.provinceCode));
  const dropped = withoutCarrierPrices(
    communeRows.filter((row) => answeredWilayas.has(row.provinceCode) && !named.has(row.codeOns)),
  );
  const priced = communeRates
    .filter((rate) => {
      const row = stored.get(rate.codeOns);
      return row === undefined || row.baseHome !== rate.home || row.baseDesk !== rate.desk;
    })
    .map((rate) => communeWithBases(stored.get(rate.codeOns), rate));
  return { upserts: [...priced, ...dropped.upserts], removals: dropped.removals };
}

export const mergeCarrierPrices = (
  rows: readonly WilayaRateRow[],
  communeRows: readonly CommuneRateRow[],
  carrierRates: readonly CarrierRate[],
): CarrierPriceMerge => ({
  rates: wilayasWithCarrierPrices(rows, carrierRates),
  communeChange: communesWithCarrierPrices(communeRows, carrierRates),
});
