import { z } from 'zod';
import { isCleanLine } from '../collections/fields';
import { idSchema } from '../ids/id-schema';
import { idempotencyKeySchema } from '../order-edit/edit';
import { hasControlCharacter } from '../text/control-characters';
import { WALLET_CURRENCY_DECIMALS, type WalletCurrency } from './currencies';
import type { LedgerType } from './ledger';
import { FINANCE_AMOUNT_MAX, FINANCE_NOTE_MAX, WALLET_NAME_MAX } from './limits';

export const MOVEMENT_KINDS = [
  'add-cash',
  'spend',
  'capital-add',
  'capital-reduce',
] as const satisfies readonly LedgerType[];
export type MovementKind = (typeof MOVEMENT_KINDS)[number];

const once = { idempotencyKey: idempotencyKeySchema };
const nameSchema = z.string().trim().min(1).max(WALLET_NAME_MAX).refine(isCleanLine);
const noteSchema = z
  .string()
  .trim()
  .min(1)
  .max(FINANCE_NOTE_MAX)
  .refine((note) => !hasControlCharacter(note, { allowLineBreaks: true }));
const currencySchema = z
  .string()
  .refine((value): value is WalletCurrency => Object.hasOwn(WALLET_CURRENCY_DECIMALS, value));
const amountSchema = z.int().min(1).max(FINANCE_AMOUNT_MAX);

export const createWalletBodySchema = z.strictObject({ name: nameSchema, currency: currencySchema, ...once });

export const updateWalletBodySchema = z
  .strictObject({ name: nameSchema.optional(), archived: z.boolean().optional(), ...once })
  .refine(({ name, archived }) => name !== undefined || archived !== undefined);

export const setBalanceBodySchema = z.strictObject({
  actual: z.int().min(0).max(FINANCE_AMOUNT_MAX),
  note: noteSchema,
  ...once,
});

export const movementBodySchema = z.strictObject({
  kind: z.enum(MOVEMENT_KINDS),
  walletId: idSchema,
  amount: amountSchema,
  note: noteSchema.optional(),
  ...once,
});

export const transferBodySchema = z.strictObject({
  fromWalletId: idSchema,
  toWalletId: idSchema,
  amount: amountSchema,
  note: noteSchema.optional(),
  ...once,
});

/** A wallet; the last two fields are there only for who may see balances. A null `name` is the default wallet's. */
export interface WalletView {
  readonly id: string;
  readonly name: string | null;
  readonly currency: WalletCurrency;
  readonly isDefault: boolean;
  readonly isArchived?: boolean;
  /** Decimal text, in the currency's smallest used unit. */
  readonly balance?: string;
}

/** What the owner put in less what they took out, in one currency, as decimal text. */
export interface CapitalView {
  readonly currency: WalletCurrency;
  readonly amount: string;
}

/** Who may not see balances gets the open wallets alone, and no `capital`. */
export interface WalletsView {
  readonly wallets: readonly WalletView[];
  readonly capital?: readonly CapitalView[];
}

/** What a write posted: an entry, or the group of a transfer's two; null when nothing had to change. */
export interface PostedView {
  readonly id: string | null;
  /** Whether the wallet of the entry, or the one a transfer leaves, is now below 0; only for who may see balances. */
  readonly isOverdrawn?: boolean;
}
