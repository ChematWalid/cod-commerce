import type { StudyInputs } from './study';

/** What a study works out, per day of its ad budget. `null` where there is nothing to divide by. */
export interface StudyResults {
  readonly ordersPerDay: number;
  readonly deliveredPerDay: number;
  readonly profitPerDay: number;
  /** Per order placed. */
  readonly profitPerOrder: number | null;
  readonly profitPerDelivered: number | null;
  /** The sale price minus the shown profit, so the two always add up. */
  readonly costPerDelivered: number | null;
  /** The most one order may cost in ads before the day loses money; rounded down. */
  readonly breakEvenAdCost: number | null;
  readonly breakEvenAdCostUsd: number | null;
}

const PERCENT = 100;
const CENTS_PER_USD = 100;
const TENTHS = 10;
/** Past the noise of binary fractions, so 534.999999999 counts as 535 before rounding down. */
const NOISE = 1e6;
const floorTo = (value: number, scale: number): number => Math.floor(Math.round(value * scale * NOISE) / NOISE) / scale;
/** `+ 0` turns a negative zero into zero. */
const dzd = (value: number): number => Math.round(value) + 0;
const count = (value: number): number => Math.round(value * TENTHS) / TENTHS;

/** What one order placed leaves before its ad: confirmed parcels are packed, then delivered or returned (D6504). */
function marginPerOrder(inputs: StudyInputs): number {
  const confirmed = inputs.confirmationRate / PERCENT;
  const delivery = inputs.deliveryRate / PERCENT;
  const perDelivery = inputs.salePrice - inputs.buyPrice - inputs.codFee + inputs.deliveryFeeDifference;
  return confirmed * (delivery * perDelivery - (1 - delivery) * inputs.returnFee - inputs.packagingCost);
}

/** `m * B / (B + F)`: the ad cost at which `B / a` orders, each leaving `m - a`, just pay the fixed costs `F`. */
function breakEven(margin: number, budget: number, fixed: number): number | null {
  if (margin <= 0) return null;
  if (fixed === 0) return margin;
  return budget === 0 ? null : (margin * budget) / (budget + fixed);
}

/** The formulas of `plugins/simulator/README.md`, the one copy the server and the dashboard share (D6501). */
export function calculateStudy(inputs: StudyInputs): StudyResults {
  const adCost = inputs.adCostPerOrderUsd * inputs.usdRate;
  const budget = inputs.adBudgetPerDayUsd * inputs.usdRate;
  const margin = marginPerOrder(inputs);
  const orders = budget / adCost;
  const delivered = orders * (inputs.confirmationRate / PERCENT) * (inputs.deliveryRate / PERCENT);
  const profit = orders * (margin - adCost) - inputs.fixedCostsPerDay;
  const profitPerDelivered = delivered === 0 ? null : dzd(profit / delivered);
  const limit = breakEven(margin, budget, inputs.fixedCostsPerDay);
  return {
    ordersPerDay: count(orders),
    deliveredPerDay: count(delivered),
    profitPerDay: dzd(profit),
    profitPerOrder: orders === 0 ? null : dzd(profit / orders),
    profitPerDelivered,
    costPerDelivered: profitPerDelivered === null ? null : inputs.salePrice - profitPerDelivered,
    breakEvenAdCost: limit === null ? null : floorTo(limit, 1),
    breakEvenAdCostUsd: limit === null ? null : floorTo(limit / inputs.usdRate, CENTS_PER_USD),
  };
}
