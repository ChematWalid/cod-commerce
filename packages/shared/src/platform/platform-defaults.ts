import { z } from 'zod';
import currencyData from './currency.json';

/** Decimal places of money amounts: prices are whole dinars (ADR 0004). */
export const MONEY_PRECISION = 0;

/** Languages the platform supports (ADR 0005). */
export const PLATFORM_LANGUAGE_CODES = ['ar', 'fr', 'en'] as const;

/** One of the {@link PLATFORM_LANGUAGE_CODES}. */
export type PlatformLanguageCode = (typeof PLATFORM_LANGUAGE_CODES)[number];

/** Narrows a string to a {@link PlatformLanguageCode}. */
export function isPlatformLanguageCode(value: string): value is PlatformLanguageCode {
  return (PLATFORM_LANGUAGE_CODES as readonly string[]).includes(value);
}

const currencyFileSchema = z
  .record(
    z.string().regex(/^[A-Z]{3}$/),
    z.strictObject({ ar: z.string().min(1), fr: z.string().min(1), en: z.string().min(1) }),
  )
  .refine((currencies) => Object.keys(currencies).length === 1);
const [currency] = Object.entries(currencyFileSchema.parse(currencyData)) as [
  [keyof typeof currencyData, Readonly<Record<PlatformLanguageCode, string>>],
];

/** The platform currency, ISO 4217: the one `currency.json` holds. */
export const PLATFORM_CURRENCY_CODE = currency[0];

/** How each language writes the platform currency beside an amount. */
export const PLATFORM_CURRENCY_SIGNS = currency[1];
