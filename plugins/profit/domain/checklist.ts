import { PROFIT_HEALTH_KEYS, type ProfitHealthItem, type ProfitHealthKey } from '@cod/shared';
import type { ReportRow } from './report-facts';

export const checklistOf = (counts: Readonly<Record<ProfitHealthKey, number>>): readonly ProfitHealthItem[] =>
  PROFIT_HEALTH_KEYS.map((key) => ({ key, count: counts[key] })).filter(({ count }) => count > 0);

export const unpricedProductsIn = (rows: readonly ReportRow[]): number =>
  new Set(rows.filter(({ isShared }) => !isShared).flatMap(({ unpricedProductIds }) => unpricedProductIds)).size;
