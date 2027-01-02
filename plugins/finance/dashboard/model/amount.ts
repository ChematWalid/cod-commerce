import {
  FINANCE_AMOUNT_MAX,
  formatAmount,
  formatDzdAmount,
  normalizeForSearch,
  PLATFORM_CURRENCY_CODE,
  WALLET_CURRENCY_DECIMALS,
  type WalletCurrency,
} from '@cod/shared';

export const HOME_CURRENCY = PLATFORM_CURRENCY_CODE satisfies WalletCurrency;

export type Sign = 'plus' | 'minus' | 'none';

export function signOf(amount: string | number): Sign {
  const value = BigInt(amount);
  if (value === 0n) return 'none';
  return value > 0n ? 'plus' : 'minus';
}

export function typedAmountOf(text: string, currency: WalletCurrency): number | null | undefined {
  const typed = normalizeForSearch(text).replace(/\s/g, '').replace('٫', '.').replace(',', '.');
  if (typed === '') return null;
  const decimals = WALLET_CURRENCY_DECIMALS[currency];
  const [, whole = '', part = ''] = /^(\d+)(?:\.(\d+))?$/.exec(typed) ?? [];
  if (whole === '' || part.length > decimals) return undefined;
  const amount = Number(`${whole}${part.padEnd(decimals, '0')}`);
  return amount <= FINANCE_AMOUNT_MAX ? amount : undefined;
}

function wholeAndPart(amount: string | number, currency: WalletCurrency): readonly [string, string] {
  const decimals = WALLET_CURRENCY_DECIMALS[currency];
  const digits = String(amount)
    .replace('-', '')
    .padStart(decimals + 1, '0');
  const end = digits.length - decimals;
  return [digits.slice(0, end), digits.slice(end)];
}

export function amountTextOf(amount: number, currency: WalletCurrency): string {
  const [whole, part] = wholeAndPart(amount, currency);
  return part === '' ? whole : `${whole}.${part}`;
}

export function sizeOf(amount: string | number, currency: WalletCurrency, language: string): string {
  const [whole, part] = wholeAndPart(amount, currency);
  if (currency === HOME_CURRENCY) return formatDzdAmount(Number(whole), language);
  const written = formatAmount(Number(whole), language);
  return `${part === '' ? written : `${written}.${part}`} ${currency}`;
}
