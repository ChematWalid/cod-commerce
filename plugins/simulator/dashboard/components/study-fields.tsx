import { TextField } from '@cod/plugin-merchant-shell/shell-api';
import { currencySign } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import {
  type FieldProblem,
  STUDY_FIELDS,
  STUDY_GROUPS,
  type StudyDraft,
  type StudyField,
  type StudyReading,
} from '../model/study-form';

const PROBLEM_MESSAGE_IDS: Readonly<Record<FieldProblem, string>> = {
  required: 'simulator.error-required',
  number: 'simulator.error-number',
  whole: 'simulator.error-whole',
  'too-small': 'simulator.error-too-small',
  'too-large': 'simulator.error-too-large',
};

interface StudyFieldsProps {
  readonly draft: StudyDraft;
  readonly problems: StudyReading['problems'];
  readonly showMissing: boolean;
  readonly onChange: (field: StudyField, text: string) => void;
}

export function StudyFields({ draft, problems, showMissing, onChange }: StudyFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const unitOf = (field: StudyField): string => {
    const { unitId } = STUDY_FIELDS[field];
    return unitId === null ? currencySign(i18n.locale) : i18n._(unitId);
  };
  const errorIdOf = (field: StudyField): string | undefined => {
    const problem = problems[field];
    if (problem === undefined || (problem === 'required' && !showMissing)) return undefined;
    return PROBLEM_MESSAGE_IDS[problem];
  };
  return STUDY_GROUPS.map((group) => (
    <fieldset key={group.titleId} className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-2 text-base font-semibold">{i18n._(group.titleId)}</legend>
      {group.fields.map((field) => (
        <TextField
          key={field}
          label={i18n._(STUDY_FIELDS[field].labelId)}
          suffix={unitOf(field)}
          inputMode={STUDY_FIELDS[field].signed === true ? 'text' : 'decimal'}
          autoComplete="off"
          className="min-h-11"
          value={draft[field]}
          errorId={errorIdOf(field)}
          onChange={(event) => {
            onChange(field, event.target.value);
          }}
        />
      ))}
    </fieldset>
  ));
}
