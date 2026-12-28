const MAX_DECIMALS = 2;

export const formatDecimal = (value: number, language: string): string =>
  new Intl.NumberFormat(language.startsWith('ar') ? 'ar' : 'en', {
    numberingSystem: 'latn',
    maximumFractionDigits: MAX_DECIMALS,
  }).format(value);
