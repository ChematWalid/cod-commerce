import { isWilayaCode, WILAYAS, type WilayaCode } from '@cod/shared';

/** A wilaya of the picker: its code, its name in the shown language, and the other language's for finding it. */
export interface WilayaOption {
  readonly code: WilayaCode;
  readonly name: string;
  readonly otherName: string;
}

const isArabic = (locale: string): boolean => locale.split(/[-_]/)[0] === 'ar';

const optionsIn = (arabic: boolean): readonly WilayaOption[] =>
  WILAYAS.map(({ code, names }) => {
    if (names === null) return { code, name: code, otherName: code };
    return arabic ? { code, name: names.ar, otherName: names.fr } : { code, name: names.fr, otherName: names.ar };
  });

// Built once per language: every row's name and every picker render read the same list.
const ARABIC_OPTIONS = optionsIn(true);
const LATIN_OPTIONS = optionsIn(false);

/**
 * Every wilaya with its name in the shown language: Arabic in Arabic, else French (the Latin name), the code when a
 * wilaya has none. shortcut: `delivery-pricing` keeps the same one-liner, hoist both into `@cod/shared` with the next
 * plugin that needs it.
 */
export const wilayaOptionsOf = (locale: string): readonly WilayaOption[] =>
  isArabic(locale) ? ARABIC_OPTIONS : LATIN_OPTIONS;

/** The name of the wilaya `code` (any string a stored hold carries) in the shown language; the code itself when unknown. */
export function wilayaNameOf(code: string, locale: string): string {
  if (!isWilayaCode(code)) return code;
  return wilayaOptionsOf(locale).find((option) => option.code === code)?.name ?? code;
}

const normal = (text: string): string => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** The wilayas whose code or either name contains `query` (accents and case ignored); all of them when it is blank. */
export function wilayasMatching(options: readonly WilayaOption[], query: string): readonly WilayaOption[] {
  const wanted = normal(query);
  if (wanted === '') return options;
  return options.filter(({ code, name, otherName }) =>
    [code, name, otherName].some((text) => normal(text).includes(wanted)),
  );
}
