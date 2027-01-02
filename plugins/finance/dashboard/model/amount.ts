import {
  FINANCE_AMOUNT_MAX,
  normalizeForSearch,
  WALLET_CURRENCY_DECIMALS,
  type WalletCurrency,
  wholeAndPart,
} from '@cod/shared';

export function typedAmountOf(text: string, currency: WalletCurrency): number | null | undefined {
  const typed = normalizeForSearch(text).replace(/\s/g, '').replace('٫', '.').replace(',', '.');
  if (typed === '') return null;
  const decimals = WALLET_CURRENCY_DECIMALS[currency];
  const [, whole = '', part = ''] = /^(\d+)(?:\.(\d+))?$/.exec(typed) ?? [];
  if (whole === '' || part.length > decimals) return undefined;
  const amount = Number(`${whole}${part.padEnd(decimals, '0')}`);
  return amount <= FINANCE_AMOUNT_MAX ? amount : undefined;
}

export function amountTextOf(amount: number, currency: WalletCurrency): string {
  const [whole, part] = wholeAndPart(amount, currency);
  return part === '' ? whole : `${whole}.${part}`;
}
