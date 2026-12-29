import type { StudyInputs } from './study';

/** What a study works out per day of its ad budget; a value is null when it cannot be worked out exactly. */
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

interface Fraction {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

const ZERO = 0n;
const ONE = 1n;
const HALVES = 2n;
const HUNDREDTHS = 100;
const TENTHS = 10;
const HUNDREDTHS_SQUARED = 10_000n;
const WHOLE_RATE = 10_000n;
const WHOLE_RATE_SQUARED = WHOLE_RATE * WHOLE_RATE;

const inHundredths = (value: number): bigint => BigInt(Math.round(value * HUNDREDTHS));

function roundedDown({ numerator, denominator }: Fraction): bigint {
  const quotient = numerator / denominator;
  return numerator % denominator < ZERO ? quotient - ONE : quotient;
}

const rounded = ({ numerator, denominator }: Fraction): bigint =>
  roundedDown({ numerator: HALVES * numerator + denominator, denominator: HALVES * denominator });

const toOneDecimal = ({ numerator, denominator }: Fraction): number =>
  Number(rounded({ numerator: numerator * BigInt(TENTHS), denominator })) / TENTHS;

function exactNumberOrNull(value: bigint | null): number | null {
  if (value === null) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function marginPerOrderBeforeAds(inputs: StudyInputs): Fraction {
  const confirmed = inHundredths(inputs.confirmationRate);
  const delivered = inHundredths(inputs.deliveryRate);
  const marginPerDelivery = BigInt(inputs.salePrice - inputs.buyPrice - inputs.codFee + inputs.deliveryFeeDifference);
  const marginPerConfirmed =
    delivered * marginPerDelivery -
    (WHOLE_RATE - delivered) * BigInt(inputs.returnFee) -
    WHOLE_RATE * BigInt(inputs.packagingCost);
  return { numerator: confirmed * marginPerConfirmed, denominator: WHOLE_RATE_SQUARED };
}

function breakEvenAdCostOf(margin: Fraction, adBudget: bigint, fixedCosts: bigint): Fraction | null {
  if (margin.numerator <= ZERO) return null;
  if (fixedCosts === ZERO) return margin;
  if (adBudget === ZERO) return null;
  return {
    numerator: margin.numerator * adBudget,
    denominator: margin.denominator * (adBudget + fixedCosts),
  };
}

const inUsdCents = ({ numerator, denominator }: Fraction, usdRate: bigint): Fraction => ({
  numerator: numerator * HUNDREDTHS_SQUARED,
  denominator: denominator * usdRate,
});

/** The one calculation of a product study, shared by the server and every frontend. */
export function calculateStudy(inputs: StudyInputs): StudyResults {
  const usdRate = inHundredths(inputs.usdRate);
  const budgetCents = inHundredths(inputs.adBudgetPerDayUsd);
  const adCostCents = inHundredths(inputs.adCostPerOrderUsd);
  const adBudget = budgetCents * usdRate;
  const fixedCosts = BigInt(inputs.fixedCostsPerDay) * HUNDREDTHS_SQUARED;
  const margin = marginPerOrderBeforeAds(inputs);
  const deliveredShare = inHundredths(inputs.confirmationRate) * inHundredths(inputs.deliveryRate);
  const delivered = { numerator: budgetCents * deliveredShare, denominator: adCostCents * WHOLE_RATE_SQUARED };
  const profit = {
    numerator:
      budgetCents * margin.numerator * HUNDREDTHS_SQUARED - adCostCents * WHOLE_RATE_SQUARED * (adBudget + fixedCosts),
    denominator: delivered.denominator * HUNDREDTHS_SQUARED,
  };
  const profitPer = (count: Fraction): bigint | null =>
    count.numerator === ZERO
      ? null
      : rounded({
          numerator: profit.numerator * count.denominator,
          denominator: profit.denominator * count.numerator,
        });
  const orders = { numerator: budgetCents, denominator: adCostCents };
  const profitPerDelivered = profitPer(delivered);
  const breakEven = breakEvenAdCostOf(margin, adBudget, fixedCosts);
  return {
    ordersPerDay: toOneDecimal(orders),
    deliveredPerDay: toOneDecimal(delivered),
    profitPerDay: Number(rounded(profit)),
    profitPerOrder: exactNumberOrNull(profitPer(orders)),
    profitPerDelivered: exactNumberOrNull(profitPerDelivered),
    costPerDelivered:
      profitPerDelivered === null ? null : exactNumberOrNull(BigInt(inputs.salePrice) - profitPerDelivered),
    breakEvenAdCost: breakEven === null ? null : Number(roundedDown(breakEven)),
    breakEvenAdCostUsd: breakEven === null ? null : Number(roundedDown(inUsdCents(breakEven, usdRate))) / HUNDREDTHS,
  };
}
