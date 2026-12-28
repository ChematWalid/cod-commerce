import { z } from 'zod';
import { isCleanLine } from '../collections/fields';

const DZD_MAX = 10_000_000;
const USD_MAX = 100_000;
const USD_MIN = 0.01;
const DZD_PER_USD_MAX = 10_000;
const PERCENT_MAX = 100;
const CENTS = 0.01;

export const STUDY_NAME_MAX = 80;

const wholeDzd = z.int().min(0).max(DZD_MAX);
const percent = z.number().min(0).max(PERCENT_MAX).multipleOf(CENTS);

export const studyInputsSchema = z.strictObject({
  buyPrice: wholeDzd,
  salePrice: wholeDzd,
  packagingCost: wholeDzd,
  codFee: wholeDzd,
  returnFee: wholeDzd,
  deliveryFeeDifference: z.int().min(-DZD_MAX).max(DZD_MAX),
  fixedCostsPerDay: wholeDzd,
  adBudgetPerDayUsd: z.number().min(0).max(USD_MAX).multipleOf(CENTS),
  adCostPerOrderUsd: z.number().min(USD_MIN).max(USD_MAX).multipleOf(CENTS),
  usdRate: z.number().min(USD_MIN).max(DZD_PER_USD_MAX).multipleOf(CENTS),
  confirmationRate: percent,
  deliveryRate: percent,
});

export type StudyInputs = z.infer<typeof studyInputsSchema>;

export const studyNameSchema = z.string().trim().min(1).max(STUDY_NAME_MAX).refine(isCleanLine);

export const studyBodySchema = z.strictObject({ name: studyNameSchema, inputs: studyInputsSchema });

export type StudyBody = z.infer<typeof studyBodySchema>;

export const studyCopyBodySchema = z.strictObject({ name: studyNameSchema });
