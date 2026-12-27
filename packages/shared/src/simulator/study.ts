import { z } from 'zod';

/**
 * A product study (P6.S5): what a merchant types about one product. Money is whole DZD (ADR 0004), except ads, which
 * are bought in USD (D6500). The bounds keep every product of the calculation a safe integer.
 */
const MONEY_MAX = 10_000_000;
const USD_MAX = 100_000;
const USD_MIN = 0.01;
const RATE_MAX = 10_000;
const PERCENT_MAX = 100;
const CENTS = 0.01;

export const STUDY_NAME_MAX = 80;

const money = z.int().min(0).max(MONEY_MAX);
const percent = z.number().min(0).max(PERCENT_MAX).multipleOf(CENTS);

export const studyInputsSchema = z.strictObject({
  buyPrice: money,
  salePrice: money,
  packagingCost: money,
  codFee: money,
  returnFee: money,
  /** What the buyer pays for delivery minus what the carrier charges, per delivered parcel (D6503). */
  deliveryFeeDifference: z.int().min(-MONEY_MAX).max(MONEY_MAX),
  fixedCostsPerDay: money,
  adBudgetPerDayUsd: z.number().min(0).max(USD_MAX).multipleOf(CENTS),
  adCostPerOrderUsd: z.number().min(USD_MIN).max(USD_MAX).multipleOf(CENTS),
  /** DZD per USD. */
  usdRate: z.number().min(USD_MIN).max(RATE_MAX).multipleOf(CENTS),
  confirmationRate: percent,
  deliveryRate: percent,
});

export type StudyInputs = z.infer<typeof studyInputsSchema>;

export const studyNameSchema = z.string().trim().min(1).max(STUDY_NAME_MAX);

export const studyBodySchema = z.strictObject({ name: studyNameSchema, inputs: studyInputsSchema });

export type StudyBody = z.infer<typeof studyBodySchema>;

export const studyCopyBodySchema = z.strictObject({ name: studyNameSchema });
