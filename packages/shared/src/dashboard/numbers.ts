import { INT_COLUMN_MAX } from '../catalog/constants';

/**
 * Number helpers every plugin dashboard shares. They live here rather than in the merchant shell's `shell-api`
 * because the dashboards' framework-free models use them, and those are unit-tested and typechecked without
 * `@vendure/dashboard`, which `shell-api` reaches.
 */

/** A whole amount or count with the display language's grouping and Latin digits, as amounts are written in Algeria. */
export function formatAmount(amount: number, language: string): string {
  return new Intl.NumberFormat(language === 'ar' ? 'ar-DZ' : 'en', { numberingSystem: 'latn' }).format(amount);
}

const WHOLE_NUMBER = /^\d+$/;

/**
 * The whole, non-negative number typed in `text`, `null` for an empty field, or `undefined` when the text is no such
 * number or exceeds `max` (by default what an `integer` column holds, ADR 0004).
 */
export function wholeNumberOf(text: string, max: number = INT_COLUMN_MAX): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!WHOLE_NUMBER.test(trimmed)) return undefined;
  const value = Number(trimmed);
  return value <= max ? value : undefined;
}

/** How many pages `total` rows fill at `pageSize` a page; an empty list still has its one page. */
export function pageCountOf(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}
