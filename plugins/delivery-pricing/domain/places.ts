import type { WilayaCode } from '@cod/shared';
import { defaultRates } from './default-prices';
import type { CommuneRateRow, WilayaRateRow } from './fee-group';
import type { CommuneRowsChange } from './ports/fee-group-repository.port';

export const missingWilayaRows = (rates: readonly WilayaRateRow[]): WilayaRateRow[] => {
  const held = new Set(rates.map(({ provinceCode }) => provinceCode));
  return defaultRates().filter(({ provinceCode }) => !held.has(provinceCode));
};

export function movedTownRows(
  rows: readonly CommuneRateRow[],
  provinceOfTown: ReadonlyMap<number, WilayaCode>,
): CommuneRowsChange {
  if (provinceOfTown.size === 0) return { upserts: [], removals: [] };
  const upserts: CommuneRateRow[] = [];
  const removals: number[] = [];
  for (const row of rows) {
    const provinceCode = provinceOfTown.get(row.codeOns);
    if (provinceCode === undefined) removals.push(row.codeOns);
    else if (provinceCode !== row.provinceCode) upserts.push({ ...row, provinceCode });
  }
  return { upserts, removals };
}
