import { AD_PLATFORMS } from './ad-spend';
import { EXPENSE_CATEGORIES } from './costs';

interface Labelled {
  readonly key: string;
  readonly label: { readonly ar: string; readonly en: string };
}

const labelIn =
  (known: readonly Labelled[]) =>
  (key: string, language: string): string =>
    known.find((one) => one.key === key)?.label[language.startsWith('ar') ? 'ar' : 'en'] ?? key;

/** What a cost is for, in the language of the reader. */
export const categoryLabelOf = labelIn(EXPENSE_CATEGORIES);

/** Where ads ran, in the language of the reader. */
export const platformLabelOf = labelIn(AD_PLATFORMS);
