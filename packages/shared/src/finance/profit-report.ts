import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { daysAfter } from '../time/business-day';
import { daySchema, pageFields } from './fields';
import type { ProfitChangeKind } from './profit-changes';
import type { ProfitGroup, ProfitLineKey } from './profit-line-rules';
import type { Rate } from './rates';

/** The profit routes under the Vendure server. */
export const PROFIT_ROUTES = {
  report: '/finance/pnl',
  health: '/finance/health',
  changes: '/finance/pnl/changes',
  products: '/finance/products',
  wilayas: '/finance/products/:id/wilayas',
  ads: '/finance/products/:id/ads',
} as const;

/** The most days one report covers, the first and the last included. */
export const PROFIT_RANGE_MAX_DAYS = 366;

const DAY_MS = 86_400_000;

export interface ReportDays {
  readonly from: string;
  readonly to: string;
}

const dayCountOf = ({ from, to }: ReportDays): number => (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;

/** Every day of a range, the first and the last included. */
export const reportDaysOf = (range: ReportDays): readonly string[] =>
  Array.from({ length: dayCountOf(range) }, (_, index) => daysAfter(range.from, index));

export const isReportRange = (range: ReportDays): boolean => {
  const count = dayCountOf(range);
  const dayAfterRange = z.iso.date().safeParse(daysAfter(range.to, 1));
  return (
    daySchema.safeParse(range.from).success && count >= 1 && count <= PROFIT_RANGE_MAX_DAYS && dayAfterRange.success
  );
};

export const rangeFields = { from: daySchema, to: daySchema, storeId: idSchema.optional() };
/** The days a report is asked for, both included, and the store it is limited to. */
export const profitRangeQuerySchema = z.strictObject(rangeFields).refine(isReportRange);
export type ProfitRangeQuery = z.output<typeof profitRangeQuerySchema>;

export const profitChangesQuerySchema = z.strictObject({ ...rangeFields, ...pageFields }).refine(isReportRange);

/** A signed amount in whole DZD: above 0 adds to profit. `percent` is of the goods collected; null when nothing was. */
export interface Figure {
  readonly amount: number;
  readonly percent: number | null;
}

export interface PnlCategory {
  readonly key: string;
  readonly amount: number;
}

/** One line of a group; `categories` only for who may see what costs are for. */
export interface PnlPart {
  readonly line: ProfitLineKey;
  readonly amount: number;
  readonly categories?: readonly PnlCategory[];
}

export interface PnlGroup extends Figure {
  readonly key: ProfitGroup;
  readonly parts: readonly PnlPart[];
}

/** One day of the range: `net` is `collected` less `costs`. */
export interface PnlDay {
  readonly day: string;
  readonly collected: number;
  readonly costs: number;
  readonly net: number;
}

/** Profit per delivered order: `incomplete` while a buy price is missing, `none` when nothing was delivered. */
export type PerDelivered =
  { readonly state: 'known'; readonly amount: number } | { readonly state: 'incomplete' } | { readonly state: 'none' };

/** The profit report; while `missing` holds something the profit is at most what it says. */
export interface Pnl {
  readonly days: ReportDays;
  readonly groups: readonly PnlGroup[];
  readonly grossProfit: Figure;
  readonly netProfit: Figure;
  /** What belongs to no single store and is not in the figures of the one asked for; null for the whole business. */
  readonly sharedElsewhere: number | null;
  /** What {@link ProfitHealthView} holds of the same days, for the same reader. */
  readonly missing: readonly ProfitHealthItem[];
  readonly missingCount: number;
  /** How many things changed these days after the last of them ended; null while they run. */
  readonly changedSince: number | null;
  readonly perDelivered: PerDelivered;
  readonly adCostPerDelivered: number | null;
  readonly deliveryRate: Rate | null;
  readonly confirmationRate: Rate | null;
  readonly series: readonly PnlDay[];
}

/** One thing that changed `day` of a range after it ended; `expenseName` only for who may see costs, of a change that names one. To others a change of any cost is `some-cost-changed`, without its store or id. */
export interface ProfitChangeView {
  readonly kind: ProfitChangeKind;
  readonly storeId: string | null;
  readonly day: string;
  readonly recordedAt: string;
  readonly codOrderId: string | null;
  readonly orderNumber: string | null;
  readonly expenseId: string | null;
  readonly expenseName?: string;
  readonly adSpendId: string | null;
  readonly rateId: string | null;
}

/** What changed a range after it ended, the newest first. */
export interface ProfitChangesView {
  readonly rows: readonly ProfitChangeView[];
  readonly nextCursor: string | null;
}

/** What can be missing from a profit: products and packaging without a buy price, costs that come back every month, units nobody settled, refunds still owed. */
export const PROFIT_HEALTH_KEYS = ['buy-prices', 'fixed-costs', 'missing-units', 'refunds-owed'] as const;
export type ProfitHealthKey = (typeof PROFIT_HEALTH_KEYS)[number];

export interface ProfitHealthItem {
  readonly key: ProfitHealthKey;
  readonly count: number;
  /** How many of `count` are packaging, where there is any. */
  readonly packagings?: number;
}

/** What is missing from the profit of a range; `missingCount` counts the items. */
export interface ProfitHealthView {
  readonly items: readonly ProfitHealthItem[];
  readonly missingCount: number;
}
