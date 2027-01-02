import { z } from 'zod';
import wilayaData from './wilaya-data.json';

/** A two-digit wilaya code. */
export type WilayaCode = keyof typeof wilayaData;

const nameSchema = z.string().min(1);
z.record(
  z.string().regex(/^\d{2}$/),
  z.strictObject({ ar: nameSchema, fr: nameSchema, spellings: z.array(nameSchema) }),
).parse(wilayaData);

/** The codes of `wilaya-data.json`, in order. A wilaya is added there; one that exists is never removed (D6989). */
export const WILAYA_CODES: readonly WilayaCode[] = (Object.keys(wilayaData) as WilayaCode[]).sort();

/** How many wilayas there are. */
export const WILAYA_COUNT = WILAYA_CODES.length;

/** Display names of a wilaya. */
export interface WilayaNames {
  readonly ar: string;
  readonly fr: string;
}

/** A wilaya, its names, and its other spellings for "type to find". */
export interface Wilaya {
  readonly code: WilayaCode;
  readonly names: WilayaNames | null;
  readonly spellings: readonly string[];
}

/** Every wilaya, in code order, with its names. */
export const WILAYAS: readonly Wilaya[] = WILAYA_CODES.map((code) => {
  const { ar, fr, spellings } = wilayaData[code];
  return { code, names: { ar, fr }, spellings };
});

/** Narrows a string to a {@link WilayaCode}; `'7'` and `'00'` are rejected. */
export function isWilayaCode(value: string): value is WilayaCode {
  return (WILAYA_CODES as readonly string[]).includes(value);
}

/** A wilaya's name for a reader of `language`: Arabic in Arabic, else its Latin one; its code when it has no name. */
export function wilayaNameOf(code: string, language: string): string {
  const names = WILAYAS.find((wilaya) => wilaya.code === code)?.names;
  return names?.[language.startsWith('ar') ? 'ar' : 'fr'] ?? code;
}

/** A wilaya code as a URL path writes it: one or two decimal digits, `1`, `01` or `16`. */
const WILAYA_CODE_PARAM = /^\d{1,2}$/;

/**
 * Reads a wilaya code from a path parameter: `'16'`, `'1'` and `'01'` give `'16'`, `'01'` and `'01'` (D3115). Anything
 * else (`'0'`, `'99'`, `'016'`, `'1.5'`, `'abc'`) gives `null`, which the API answers as "province not found".
 */
export function parseWilayaCodeParam(param: string): WilayaCode | null {
  if (!WILAYA_CODE_PARAM.test(param)) return null;
  const code = param.padStart(2, '0');
  return isWilayaCode(code) ? code : null;
}
