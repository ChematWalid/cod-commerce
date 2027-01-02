import { BEFORE, BUSINESS, FROM } from '../../../finance/tests/fakes/money-rows';
import { type GivenRows, overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import type { ViewFigures } from '../../domain/view-figures';
import { PRODUCT_FIGURES_SQL } from '../../infrastructure/product-figures.sql';
import { AD_FIGURES_SQL, WILAYA_FIGURES_SQL } from '../../infrastructure/product-part-figures.sql';
import { REPORT_ROWS_SQL } from '../../infrastructure/report-rows.sql';

type Figure = Exclude<keyof ViewFigures, 'key' | 'isOutside' | 'isIncomplete' | 'campaign'>;
type Stored = { readonly [K in keyof ViewFigures]: ViewFigures[K] | string };

export const FIGURES: readonly Figure[] = ['profit', 'collected', 'adCost', 'delivered', 'cameBack', 'placed'];

export const sumIn = (rows: readonly ViewFigures[], figure: Figure): number =>
  rows.reduce((sum, row) => sum + (row[figure] ?? 0), 0);

export const profitsIn = (rows: readonly ViewFigures[]): object =>
  Object.fromEntries(rows.map(({ key, isOutside, profit }) => [isOutside ? 'outside' : (key ?? 'unknown'), profit]));

export function figuresKit(sql: Parameters<typeof overRows>[0], storeId: string | null = null) {
  const range = [BUSINESS, FROM, BEFORE, storeId];
  const read = async (statement: string, rows: GivenRows, only: string | boolean): Promise<readonly ViewFigures[]> => {
    const found = await overRows(sql)<Stored>(statement, [...range, only], rows);
    return found.map((row) => ({
      ...(row as ViewFigures),
      ...{ profit: Number(row.profit), collected: Number(row.collected) },
      adCost: row.adCost === null ? null : Number(row.adCost),
    }));
  };
  return {
    products: (rows: GivenRows, isSpread = false) => read(PRODUCT_FIGURES_SQL, rows, isSpread),
    wilayas: (rows: GivenRows, productId: string) => read(WILAYA_FIGURES_SQL, rows, productId),
    ads: (rows: GivenRows, productId: string) => read(AD_FIGURES_SQL, rows, productId),
    report: async (rows: GivenRows): Promise<Readonly<Record<'profit' | 'collected', number>>> => {
      const all = await overRows(sql)<{ line: string; amount: string; isShared: boolean }>(
        REPORT_ROWS_SQL,
        range,
        rows,
      );
      const own = all.filter(({ isShared }) => !isShared);
      const sumOf = (lines: typeof own): number => lines.reduce((sum, { amount }) => sum + Number(amount), 0);
      return { profit: sumOf(own), collected: sumOf(own.filter(({ line }) => line === 'goods')) };
    },
  };
}
