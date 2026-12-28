import { isolateLtr } from '../../text/bidi-isolate';
import { z } from 'zod';
import type { PlatformLanguageCode } from '../../platform/platform-defaults';
import ar from './ar.json';
import en from './en.json';
import fr from './fr.json';
import numberFormatData from './number-format.json';

/** A storefront language: the store's language decides it, never the buyer's browser (ADR 0005). */
export type StorefrontLocale = PlatformLanguageCode;

/** A message with one text per CLDR plural category; `other` is the fallback for a missing category. */
export type PluralMessage = Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> & { readonly other: string };

/** One catalogue entry: a plain text or plural forms. Placeholders are written `{name}`. */
export type StorefrontMessage = string | PluralMessage;

/** Every storefront message key; English is the reference catalogue. */
export type StorefrontMessageKey = keyof typeof en;

/** One language's storefront catalogue. */
export type StorefrontMessages = Readonly<Record<StorefrontMessageKey, StorefrontMessage>>;

/** Values a message's placeholders take; `count` also picks the plural form. */
export type MessageParams = Readonly<Record<string, string | number>>;

/**
 * The raw ar/fr/en catalogues (D3212). `pnpm i18n:check` proves they hold the same keys, no empty text and all six
 * Arabic plural forms, which is why they can be read as {@link StorefrontMessages}.
 */
export const STOREFRONT_CATALOGUES: Readonly<Record<StorefrontLocale, Readonly<Record<string, unknown>>>> = {
  ar,
  fr,
  en,
};

const numberFormatSchema = z.strictObject({
  /** The BCP 47 tag Intl places digit groups and picks plural forms with. */
  intlLocale: z.string().min(1),
  /** What separates digit groups: never `.` or `,` where a reader could take it for a decimal mark (`3.200 د.ج`). */
  groupSeparator: z.string().min(1),
});

/**
 * How each store language writes numbers, read from `number-format.json`: data, never code, like every money format
 * (ADR 0019 §4). Checked when the module loads, so a bad edit fails fast.
 */
const NUMBER_FORMATS: Readonly<Record<StorefrontLocale, z.output<typeof numberFormatSchema>>> = z
  .strictObject({ ar: numberFormatSchema, fr: numberFormatSchema, en: numberFormatSchema })
  .parse(numberFormatData);

const PLACEHOLDER = /\{([a-zA-Z][a-zA-Z0-9]*)\}/g;

/** Number placeholders that are labels, not quantities: a year written `2 026` or `2,026` reads as an amount. */
const UNGROUPED_NUMBER_PARAMS: ReadonlySet<string> = new Set(['year']);

/** The catalogue of `locale`. */
export function storefrontMessages(locale: StorefrontLocale): StorefrontMessages {
  return STOREFRONT_CATALOGUES[locale] as StorefrontMessages;
}

/**
 * A whole number with Latin digits, as amounts are written in Algeria: Intl places the digit groups for the language,
 * `number-format.json` gives their separator (`12 500` in Arabic and French, `12,500` in English).
 */
export function formatNumber(locale: StorefrontLocale, value: number): string {
  const { intlLocale, groupSeparator } = NUMBER_FORMATS[locale];
  const text = new Intl.NumberFormat(intlLocale, { numberingSystem: 'latn', maximumFractionDigits: 0 })
    .formatToParts(value)
    .map((part) => (part.type === 'group' ? groupSeparator : part.value))
    .join('');
  return value < 0 && locale === 'ar' ? isolateLtr(text) : text;
}

function pluralText(locale: StorefrontLocale, message: PluralMessage, count: unknown): string {
  if (typeof count !== 'number') return message.other;
  const category = new Intl.PluralRules(NUMBER_FORMATS[locale].intlLocale).select(count);
  return message[category] ?? message.other;
}

function placeholderText(locale: StorefrontLocale, name: string, value: string | number): string {
  if (typeof value === 'string') return value;
  return UNGROUPED_NUMBER_PARAMS.has(name) ? String(value) : formatNumber(locale, value);
}

function fillPlaceholders(locale: StorefrontLocale, text: string, params: MessageParams): string {
  return text.replace(PLACEHOLDER, (whole, name: string) => {
    const value = params[name];
    return value === undefined ? whole : placeholderText(locale, name, value);
  });
}

/**
 * The text of `key` in `locale`, with the plural form picked by `params.count` (`Intl.PluralRules`, so Arabic gets
 * zero/one/two/few/many/other) and `{name}` placeholders filled. Numbers get the language's grouping, except label-like
 * ones such as `year`. A missing parameter stays visible as `{name}`.
 */
export function formatMessage(locale: StorefrontLocale, key: StorefrontMessageKey, params: MessageParams = {}): string {
  const message = storefrontMessages(locale)[key];
  const text = typeof message === 'string' ? message : pluralText(locale, message, params['count']);
  return fillPlaceholders(locale, text, params);
}

/** The message that writes an amount of each currency the catalogue spells; another one is written with its code. */
const CURRENCY_MESSAGES: Readonly<Record<string, StorefrontMessageKey>> = { DZD: 'money.dzd' };

/**
 * A whole amount of `currency` as the store's language writes it (D3312): the currency comes from the quote, never
 * from the code. A currency without a catalogue message is written `1,200 EUR`. The amount never wraps from its
 * currency.
 */
export function formatMoney(locale: StorefrontLocale, amount: number, currency: string): string {
  const number = formatNumber(locale, amount);
  const key = Object.hasOwn(CURRENCY_MESSAGES, currency) ? CURRENCY_MESSAGES[currency] : undefined;
  return key === undefined ? `${number}\u00a0${currency}` : formatMessage(locale, key, { amount: number });
}

/** A whole-DZD amount as the store's language writes it, on one line: `12 500 DA`, `12,500 DA`, `12 500 د.ج`. */
export function formatDzd(locale: StorefrontLocale, amount: number): string {
  return formatMoney(locale, amount, 'DZD');
}
