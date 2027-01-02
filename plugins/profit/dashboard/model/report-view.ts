import {
  AFTER_GROSS_PROFIT,
  categoryLabelOf,
  formatDzdAmount,
  type PerDelivered,
  platformLabelOf,
  type PnlGroup,
  type PnlPart,
  type ProfitGroup,
  type ProfitLineKey,
} from '@cod/shared';

export const GROUP_IDS: Readonly<Record<ProfitGroup, string>> = {
  collected: 'profit.group-collected',
  goods: 'profit.group-goods',
  delivery: 'profit.group-delivery',
  returns: 'profit.group-returns',
  carriers: 'profit.group-carriers',
  ads: 'profit.group-ads',
  expenses: 'profit.group-expenses',
};

export const LINE_IDS: Readonly<Record<ProfitLineKey, string>> = {
  goods: 'profit.line-goods',
  'goods-cost': 'profit.line-goods-cost',
  'goods-lost': 'profit.line-goods-lost',
  'stock-lost': 'profit.line-stock-lost',
  'packaging-used': 'profit.line-packaging-used',
  'delivery-charged': 'profit.line-delivery-charged',
  'carrier-delivery-fees': 'profit.line-carrier-delivery-fees',
  'return-fees': 'profit.line-return-fees',
  refunds: 'profit.line-refunds',
  'unpaid-cash': 'profit.line-unpaid-cash',
  compensation: 'profit.line-compensation',
  'ad-spend': 'profit.line-ad-spend',
  expenses: 'profit.line-expenses',
};

export interface Waterfall {
  readonly toGross: readonly PnlGroup[];
  readonly toNet: readonly PnlGroup[];
}

export const waterfallOf = (groups: readonly PnlGroup[]): Waterfall => ({
  toGross: groups.filter(({ key }) => !AFTER_GROSS_PROFIT.includes(key)),
  toNet: groups.filter(({ key }) => AFTER_GROSS_PROFIT.includes(key)),
});

export const partsShown = ({ parts }: PnlGroup): readonly PnlPart[] => {
  const moved = parts.filter(({ amount, categories = [] }) => amount !== 0 || categories.length > 0);
  const [only] = moved;
  return moved.length === 1 && parts.length === 1 && (only?.categories ?? []).length === 0 ? [] : moved;
};

export const categoryNameOf = (line: ProfitLineKey, key: string, language: string): string =>
  (line === 'ad-spend' ? platformLabelOf : categoryLabelOf)(key, language);

const FULL_BAR = 100;
export const barWidthOf = (percent: number | null): number => Math.min(Math.abs(percent ?? 0), FULL_BAR);

const SIGNS = { above: '+', below: '−' } as const;

export function flowTextOf(amount: number, language: string): string {
  const size = formatDzdAmount(Math.abs(amount), language);
  if (amount === 0) return size;
  return `${amount > 0 ? SIGNS.above : SIGNS.below}${size}`;
}

export function netSentenceIdOf(amount: number, missingCount: number): string {
  if (amount < 0) return missingCount > 0 ? 'profit.loss-at-least' : 'profit.loss-of';
  return missingCount > 0 ? 'profit.at-most' : 'profit.exactly';
}

export const PER_DELIVERED_IDS: Readonly<Record<Exclude<PerDelivered['state'], 'known'>, string>> = {
  incomplete: 'profit.incomplete',
  none: 'profit.none-delivered',
};
