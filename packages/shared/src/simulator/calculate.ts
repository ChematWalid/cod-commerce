import type { StudyInputs } from './study';

/** What a study works out per day of its ad budget; a value is null when there is nothing to divide by. */
export interface StudyResults {
  readonly ordersPerDay: number;
  readonly deliveredPerDay: number;
  readonly profitPerDay: number;
  readonly profitPerOrder: number | null;
  readonly profitPerDelivered: number | null;
  readonly costPerDelivered: number | null;
  readonly breakEvenAdCost: number | null;
  readonly breakEvenAdCostUsd: number | null;
}

const PERCENT = 100;
const WHOLE_DZD = 1;
const CENTS_PER_USD = 100;
const TENTHS = 10;
const BINARY_FRACTION_PRECISION = 1e6;

const withoutNegativeZero = (value: number): number => (value === 0 ? 0 : value);
const withoutBinaryNoise = (value: number): number =>
  Math.round(value * BINARY_FRACTION_PRECISION) / BINARY_FRACTION_PRECISION;
const roundedDownTo = (stepsPerUnit: number, value: number): number =>
  Math.floor(withoutBinaryNoise(value * stepsPerUnit)) / stepsPerUnit;
const toWholeDzd = (value: number): number => withoutNegativeZero(Math.round(value));
const toOneDecimal = (value: number): number => Math.round(value * TENTHS) / TENTHS;

function marginPerOrderBeforeAds(inputs: StudyInputs): number {
  const confirmedShare = inputs.confirmationRate / PERCENT;
  const deliveredShare = inputs.deliveryRate / PERCENT;
  const returnedShare = 1 - deliveredShare;
  const marginPerDelivery = inputs.salePrice - inputs.buyPrice - inputs.codFee + inputs.deliveryFeeDifference;
  const marginPerConfirmed =
    deliveredShare * marginPerDelivery - returnedShare * inputs.returnFee - inputs.packagingCost;
  return confirmedShare * marginPerConfirmed;
}

function breakEvenAdCostOf(marginPerOrder: number, adBudget: number, fixedCosts: number): number | null {
  if (marginPerOrder <= 0) return null;
  if (fixedCosts === 0) return marginPerOrder;
  if (adBudget === 0) return null;
  const adsShareOfSpending = adBudget / (adBudget + fixedCosts);
  return marginPerOrder * adsShareOfSpending;
}

/** The one calculation of a product study, shared by the server and every frontend. */
export function calculateStudy(inputs: StudyInputs): StudyResults {
  const adCost = inputs.adCostPerOrderUsd * inputs.usdRate;
  const adBudget = inputs.adBudgetPerDayUsd * inputs.usdRate;
  const marginPerOrder = marginPerOrderBeforeAds(inputs);
  const orders = adBudget / adCost;
  const delivered = orders * (inputs.confirmationRate / PERCENT) * (inputs.deliveryRate / PERCENT);
  const profit = orders * (marginPerOrder - adCost) - inputs.fixedCostsPerDay;
  const profitPerDelivered = delivered === 0 ? null : toWholeDzd(profit / delivered);
  const breakEven = breakEvenAdCostOf(marginPerOrder, adBudget, inputs.fixedCostsPerDay);
  return {
    ordersPerDay: toOneDecimal(orders),
    deliveredPerDay: toOneDecimal(delivered),
    profitPerDay: toWholeDzd(profit),
    profitPerOrder: orders === 0 ? null : toWholeDzd(profit / orders),
    profitPerDelivered,
    costPerDelivered: profitPerDelivered === null ? null : inputs.salePrice - profitPerDelivered,
    breakEvenAdCost: breakEven === null ? null : roundedDownTo(WHOLE_DZD, breakEven),
    breakEvenAdCostUsd: breakEven === null ? null : roundedDownTo(CENTS_PER_USD, breakEven / inputs.usdRate),
  };
}
