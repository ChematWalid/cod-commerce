import { formatAmount, formatDzdAmount } from '../dashboard/numbers';
import { PLATFORM_CURRENCY_CODE } from '../platform/platform-defaults';
import { WALLET_CURRENCY_DECIMALS, type WalletCurrency } from './currencies';

export const HOME_CURRENCY = PLATFORM_CURRENCY_CODE satisfies WalletCurrency;

/** Which side of 0 an amount is on, for the words that stand before it. */
export type Sign = 'plus' | 'minus' | 'none';

const NOTHING = 0n;

export function signOf(amount: string | number): Sign {
  const value = BigInt(amount);
  if (value === NOTHING) return 'none';
  return value > NOTHING ? 'plus' : 'minus';
}

/** The digits of an amount without its sign: the whole units, and the decimals of its currency. */
export function wholeAndPart(amount: string | number, currency: WalletCurrency): readonly [string, string] {
  const decimals = WALLET_CURRENCY_DECIMALS[currency];
  const digits = String(amount)
    .replace('-', '')
    .padStart(decimals + 1, '0');
  const end = digits.length - decimals;
  return [digits.slice(0, end), digits.slice(end)];
}

/** How much an amount is, without its sign, as it is read in `language`. */
export function sizeOf(amount: string | number, currency: WalletCurrency, language: string): string {
  const [whole, part] = wholeAndPart(amount, currency);
  if (currency === HOME_CURRENCY) return formatDzdAmount(Number(whole), language);
  const written = formatAmount(Number(whole), language);
  return `${part === '' ? written : `${written}.${part}`} ${currency}`;
}
