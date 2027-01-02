import { z } from 'zod';
import walletCurrencies from './wallet-currencies.json';

export type WalletCurrency = keyof typeof walletCurrencies;

/** Decimals of each wallet currency: an amount is a whole number of its smallest used unit. */
export const WALLET_CURRENCY_DECIMALS: Readonly<Record<WalletCurrency, number>> = walletCurrencies;

export const walletCurrencySchema = z
  .string()
  .refine((value): value is WalletCurrency => Object.hasOwn(WALLET_CURRENCY_DECIMALS, value));
