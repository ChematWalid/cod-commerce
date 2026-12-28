import { STUDY_NAME_MAX, type StudyDefaults, type StudyInputs, studyInputsSchema, toAsciiDigits } from '@cod/shared';

export type StudyField = keyof StudyInputs;
export type StudyDraft = Readonly<Record<StudyField, string>>;
export type FieldProblem = 'required' | 'number' | 'whole' | 'too-small' | 'too-large';

interface FieldSpec {
  readonly labelId: string;
  readonly unitId: string;
  readonly decimals?: boolean;
  readonly signed?: boolean;
}

const DZD = 'simulator.unit-dzd';
const USD = 'simulator.unit-usd';
const PERCENT = 'simulator.unit-percent';

export const STUDY_FIELDS: Readonly<Record<StudyField, FieldSpec>> = {
  buyPrice: { labelId: 'simulator.field-buy-price', unitId: DZD },
  salePrice: { labelId: 'simulator.field-sale-price', unitId: DZD },
  packagingCost: { labelId: 'simulator.field-packaging-cost', unitId: DZD },
  deliveryFeeDifference: { labelId: 'simulator.field-delivery-difference', unitId: DZD, signed: true },
  adBudgetPerDayUsd: { labelId: 'simulator.field-ad-budget', unitId: USD, decimals: true },
  adCostPerOrderUsd: { labelId: 'simulator.field-ad-cost', unitId: USD, decimals: true },
  usdRate: { labelId: 'simulator.field-usd-rate', unitId: DZD, decimals: true },
  confirmationRate: { labelId: 'simulator.field-confirmation-rate', unitId: PERCENT, decimals: true },
  deliveryRate: { labelId: 'simulator.field-delivery-rate', unitId: PERCENT, decimals: true },
  codFee: { labelId: 'simulator.field-cod-fee', unitId: DZD },
  returnFee: { labelId: 'simulator.field-return-fee', unitId: DZD },
  fixedCostsPerDay: { labelId: 'simulator.field-fixed-costs', unitId: DZD },
};

export const STUDY_GROUPS: readonly { readonly titleId: string; readonly fields: readonly StudyField[] }[] = [
  { titleId: 'simulator.group-price', fields: ['buyPrice', 'salePrice', 'packagingCost', 'deliveryFeeDifference'] },
  { titleId: 'simulator.group-ads', fields: ['adBudgetPerDayUsd', 'adCostPerOrderUsd', 'usdRate'] },
  { titleId: 'simulator.group-rates', fields: ['confirmationRate', 'deliveryRate'] },
  { titleId: 'simulator.group-fees', fields: ['codFee', 'returnFee', 'fixedCostsPerDay'] },
];

const FIELD_NAMES = Object.keys(STUDY_FIELDS) as StudyField[];

const DECIMAL_MARKS = /[,٫]/g;
const MINUS_SIGN = /−/g;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;
const WHOLE_NUMBER = /^-?\d+$/;
const AT_MOST_TWO_DECIMALS = /^-?\d+(\.\d{1,2})?$/;

type Reading = { readonly value: number } | { readonly problem: FieldProblem };

function readField(field: StudyField, text: string): Reading {
  const typed = toAsciiDigits(text.trim()).replace(MINUS_SIGN, '-').replace(DECIMAL_MARKS, '.');
  if (typed === '') return { problem: 'required' };
  if (!PLAIN_NUMBER.test(typed)) return { problem: 'number' };
  const decimals = STUDY_FIELDS[field].decimals === true;
  if (!(decimals ? AT_MOST_TWO_DECIMALS : WHOLE_NUMBER).test(typed)) {
    return { problem: decimals ? 'number' : 'whole' };
  }
  const value = Number(typed);
  const issue = studyInputsSchema.shape[field].safeParse(value).error?.issues[0];
  if (issue === undefined) return { value };
  return { problem: issue.code === 'too_big' ? 'too-large' : 'too-small' };
}

export interface StudyReading {
  readonly inputs: StudyInputs | null;
  readonly problems: Readonly<Partial<Record<StudyField, FieldProblem>>>;
}

export function readStudy(draft: StudyDraft): StudyReading {
  const readings = FIELD_NAMES.map((field) => [field, readField(field, draft[field])] as const);
  const problems = Object.fromEntries(
    readings.flatMap(([field, reading]) => ('problem' in reading ? [[field, reading.problem]] : [])),
  );
  if (Object.keys(problems).length > 0) return { inputs: null, problems };
  const values = readings.map(([field, reading]) => [field, 'value' in reading ? reading.value : 0]);
  return { inputs: Object.fromEntries(values) as StudyInputs, problems };
}

const draftOf = (values: Partial<Record<StudyField, number | null>>): StudyDraft =>
  Object.fromEntries(FIELD_NAMES.map((field) => [field, String(values[field] ?? '')])) as StudyDraft;

export const draftOfInputs = (inputs: StudyInputs): StudyDraft => draftOf(inputs);

export const draftOfDefaults = (defaults: StudyDefaults): StudyDraft => draftOf(defaults);

export function fittedName(name: string): string {
  let fitted = '';
  for (const character of name) {
    if (fitted.length + character.length > STUDY_NAME_MAX) break;
    fitted += character;
  }
  return fitted.trim();
}
