import { INT_COLUMN_MAX } from '../catalog/constants';
import { PLATFORM_CURRENCY_SIGNS } from '../platform/platform-defaults';
import { formatDzd, formatNumber, NUMBER_FORMATS, type StorefrontLocale } from '../storefront/i18n/catalogue';

/**
 * Number helpers every plugin dashboard shares. They live here rather than in the merchant shell's `shell-api`
 * because the dashboards' framework-free models use them, and those are unit-tested and typechecked without
 * `@vendure/dashboard`, which `shell-api` reaches.
 */

/** The dashboard speaks Arabic or English: its display language (`ar`, `ar-DZ`, `en`…) as a shared number format. */
const localeOf = (language: string): StorefrontLocale => (language.split(/[-_]/)[0] === 'ar' ? 'ar' : 'en');

/**
 * A whole amount or count as the storefront writes it in the display language (`formatNumber`: Latin digits, the
 * language's group separator from data).
 */
export function formatAmount(amount: number, language: string): string {
  return formatNumber(localeOf(language), amount);
}

/** A whole-DZD amount with its currency, on one line, as the storefront writes it (`formatDzd`): `12 500 د.ج`. */
export function formatDzdAmount(amount: number, language: string): string {
  return formatDzd(localeOf(language), amount);
}

/** The Intl tag the display language's dates and numbers are written with. */
export function intlLocaleOf(language: string): string {
  return NUMBER_FORMATS[localeOf(language)].intlLocale;
}

/** The platform currency as the display language writes it, for the unit of a money field. */
export function currencySign(language: string): string {
  return PLATFORM_CURRENCY_SIGNS[localeOf(language)];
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
