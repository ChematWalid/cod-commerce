import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { commaListOf } from '../text/comma-list';
import type { WalletCurrency } from './currencies';
import { daySchema, pageFields } from './fields';
import { LEDGER_FILTER_MAX_VALUES } from './limits';
import type { MemberNamesView } from './members';

export const LEDGER_TYPES = [
  'stock-purchase',
  'stock-purchase-correction',
  'carrier-payout',
  'carrier-charge-paid',
  'add-cash',
  'spend',
  'transfer-in',
  'transfer-out',
  'balance-correction',
  'capital-add',
  'capital-reduce',
  'buyer-refund',
  'carrier-compensation',
  'carrier-compensation-returned',
  'expense',
  'expense-correction',
  'ad-spend',
  'ad-spend-correction',
  'salary',
  'salary-correction',
  'undo',
] as const;
export type LedgerType = (typeof LEDGER_TYPES)[number];

export const LEDGER_DIRECTIONS = ['in', 'out'] as const;
export type LedgerDirection = (typeof LEDGER_DIRECTIONS)[number];

/** The ledger list's query; `from` and `to` are whole days in the business's time zone. */
export const ledgerQuerySchema = z
  .strictObject({
    walletIds: commaListOf(idSchema, LEDGER_FILTER_MAX_VALUES).optional(),
    types: commaListOf(z.enum(LEDGER_TYPES), LEDGER_FILTER_MAX_VALUES).optional(),
    direction: z.enum(LEDGER_DIRECTIONS).optional(),
    from: daySchema.optional(),
    to: daySchema.optional(),
    ...pageFields,
  })
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to);

/** One entry of the ledger; `amount` is signed, in the currency's smallest used unit. */
export interface LedgerRowView {
  readonly id: string;
  readonly occurredAt: string;
  readonly walletId: string;
  readonly type: LedgerType;
  readonly amount: number;
  readonly currency: WalletCurrency;
  readonly groupId: string | null;
  readonly storeId: string | null;
  readonly codOrderId: string | null;
  readonly carrierAccountId: string | null;
  readonly itemName: string | null;
  readonly quantity: number | null;
  readonly actorId: string | null;
  readonly note: string | null;
  /** When the purchase was booked that a `stock-purchase-correction` row corrects. */
  readonly correctsPurchaseOf?: string;
  /** The row stands for every salary entry of its day, since its reader may not see single ones. */
  readonly isDayTotal?: true;
}

/** Sums of one currency as decimal text, since they may pass what a JSON number holds exactly; `out` is positive. */
export interface LedgerTotalView {
  readonly currency: WalletCurrency;
  readonly in: string;
  readonly out: string;
  readonly net: string;
}

export interface LedgerPageView {
  readonly rows: readonly LedgerRowView[];
  readonly nextCursor: string | null;
  readonly totals: readonly LedgerTotalView[];
  readonly members: MemberNamesView;
}
