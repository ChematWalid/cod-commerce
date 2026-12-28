import { calculateStudy, STUDY_NAME_MAX, studyNameSchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { actionsFor } from '../../dashboard/model/actions';
import {
  draftOfDefaults,
  draftOfInputs,
  fittedName,
  readStudy,
  type StudyDraft,
} from '../../dashboard/model/study-form';

const typed: StudyDraft = {
  buyPrice: '1000',
  salePrice: '3000',
  packagingCost: '50',
  codFee: '0',
  returnFee: '200',
  deliveryFeeDifference: '0',
  fixedCostsPerDay: '1000',
  adBudgetPerDayUsd: '20',
  adCostPerOrderUsd: '1',
  usdRate: '250',
  confirmationRate: '50',
  deliveryRate: '60',
};

const read = (changes: Partial<StudyDraft>) => readStudy({ ...typed, ...changes });

describe('the study form', () => {
  it('reads Arabic-Indic and Persian digits, a comma and the Arabic decimal mark', () => {
    const { inputs } = read({
      buyPrice: ' ١٠٠٠ ',
      salePrice: '۳۰۰۰',
      adBudgetPerDayUsd: '٢٠,٥',
      adCostPerOrderUsd: '1٫25',
      deliveryFeeDifference: '−١٠٠',
    });

    expect(inputs).toMatchObject({
      buyPrice: 1000,
      salePrice: 3000,
      adBudgetPerDayUsd: 20.5,
      adCostPerOrderUsd: 1.25,
      deliveryFeeDifference: -100,
    });
  });

  it.each([
    ['buyPrice', '', 'required'],
    ['buyPrice', '1,000', 'whole'],
    ['buyPrice', '10.0', 'whole'],
    ['buyPrice', '1 000', 'number'],
    ['adBudgetPerDayUsd', '1,000', 'number'],
    ['buyPrice', '-1', 'too-small'],
    ['adCostPerOrderUsd', '0', 'too-small'],
    ['confirmationRate', '101', 'too-large'],
  ] as const)('refuses %s "%s" as %s and works nothing out', (field, text, problem) => {
    expect(read({ [field]: text })).toEqual({ inputs: null, problems: { [field]: problem } });
  });

  it('keeps zero rates finite', () => {
    const { inputs } = read({ confirmationRate: '0', deliveryRate: '0' });

    const values = inputs === null ? [] : Object.values(calculateStudy(inputs));

    expect(values).toHaveLength(8);
    expect(values.every((value) => value === null || Number.isFinite(value))).toBe(true);
  });

  it('starts a new study from the defaults, leaving the rest empty', () => {
    const draft = draftOfDefaults({ returnFee: 200, codFee: 0, usdRate: null });

    expect(draft).toMatchObject({ returnFee: '200', codFee: '0', usdRate: '', buyPrice: '' });
    expect(draftOfDefaults({ returnFee: 200, codFee: 0, usdRate: 250.5 }).usdRate).toBe('250.5');
  });

  it('reopens saved inputs as they were saved', () => {
    const { inputs } = read({ deliveryFeeDifference: '-100', usdRate: '250.55' });

    expect(inputs && readStudy(draftOfInputs(inputs)).inputs).toEqual(inputs);
  });

  it('cuts a copy name to what a study may be called, without splitting a character', () => {
    const name = fittedName(`${'x'.repeat(STUDY_NAME_MAX - 1)}😀 tail`);

    expect(studyNameSchema.safeParse(name).success).toBe(true);
    expect(name).toBe('x'.repeat(STUDY_NAME_MAX - 1));
  });
});

describe('what a member may do with studies', () => {
  const allowed = (...keys: string[]) => actionsFor(new Set(keys));

  it('needs view and manage to duplicate, and its own key to delete', () => {
    expect(allowed('finance.study.view')).toEqual({ save: false, duplicate: false, remove: false });
    expect(allowed('finance.study.manage')).toEqual({ save: true, duplicate: false, remove: false });
    expect(allowed('finance.study.view', 'finance.study.manage')).toMatchObject({ duplicate: true, remove: false });
    expect(allowed('finance.study.delete')).toMatchObject({ save: false, remove: true });
  });
});
