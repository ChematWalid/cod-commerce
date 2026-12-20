import { WILAYAS } from '@cod/shared';

/** A wilaya of the picker: its code, its name in the shown language, and the other language's for finding it. */
export interface WilayaOption {
  readonly code: string;
  readonly name: string;
  readonly otherName: string;
}

const isArabic = (locale: string): boolean => locale.split(/[-_]/)[0] === 'ar';

const optionsIn = (arabic: boolean): readonly WilayaOption[] =>
  WILAYAS.map(({ code, names }) => {
    if (names === null) return { code, name: code, otherName: code };
    return arabic ? { code, name: names.ar, otherName: names.fr } : { code, name: names.fr, otherName: names.ar };
  });

const ARABIC_OPTIONS = optionsIn(true);
const LATIN_OPTIONS = optionsIn(false);

/**
 * Every wilaya with its name in the shown language: Arabic in Arabic, else French. shortcut: spam and
 * delivery-pricing keep the same one-liner (a plugin never imports another's internals); hoist all three into
 * `@cod/shared` with the next plugin that needs it.
 */
export const wilayaOptionsOf = (locale: string): readonly WilayaOption[] =>
  isArabic(locale) ? ARABIC_OPTIONS : LATIN_OPTIONS;

/** The name of the wilaya `code` in the shown language; the code itself when unknown. */
export const wilayaNameOf = (code: string, locale: string): string =>
  wilayaOptionsOf(locale).find((option) => option.code === code)?.name ?? code;

const normal = (text: string): string => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Whether `query` (accents and case ignored) is in the code or either name; always true when blank. */
export function wilayaMatches({ code, name, otherName }: WilayaOption, query: string): boolean {
  const wanted = normal(query);
  return wanted === '' || [code, name, otherName].some((text) => normal(text).includes(wanted));
}
