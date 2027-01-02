import { z } from 'zod';
import type { ExpenseCategory } from './costs';
import windows from './outlook-windows.json';

/** How many days ahead the forecast may look. */
export const OUTLOOK_WINDOWS: readonly number[] = windows;

export const outlookWindowSchema = z.coerce.number().refine((days) => OUTLOOK_WINDOWS.includes(days));

export const outlookQuerySchema = z.strictObject({ days: outlookWindowSchema });

export interface DueExpenseView {
  /** Null for the salaries of the team, which their category names. */
  readonly name: string | null;
  readonly category: ExpenseCategory;
  /** A day (`YYYY-MM-DD`) in the business's time zone. */
  readonly dueOn: string;
  /** Whole DZD. */
  readonly amount: number;
}

/** What leaves the wallets from today to the last day of the window, against the cash of the DZD wallets; sums are decimal text, whole DZD. */
export interface OutlookView {
  readonly cashNow: string;
  readonly due: readonly DueExpenseView[];
  readonly dueTotal: string;
  /** `cashNow` less `dueTotal`; below 0 when the cash does not cover it. */
  readonly cashAfter: string;
  /** The costs paid from no wallet that fall due in the window; in neither `due` nor the totals above. */
  readonly dueWithoutWallet: string;
}
