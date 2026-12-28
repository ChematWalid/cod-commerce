import { TapButton, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { calculateStudy, type StudyBody, studyNameSchema } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, type SyntheticEvent, useState } from 'react';
import { readStudy, type StudyDraft, type StudyReading } from '../model/study-form';
import { StudyFields } from './study-fields';
import { Money, StudyResultsPanel } from './study-results';

export interface EditedStudy {
  readonly id: string | null;
  readonly name: string;
  readonly draft: StudyDraft;
}

interface StudyEditorProps {
  readonly study: EditedStudy;
  readonly canSave: boolean;
  readonly saving: boolean;
  readonly onChange: (study: EditedStudy) => void;
  readonly onSave: (body: StudyBody) => void;
  readonly onBack: () => void;
}

interface NameFieldProps {
  readonly name: string;
  readonly refused: boolean;
  readonly onChange: (name: string) => void;
}

function NameField({ name, refused, onChange }: NameFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <TextField
      label={i18n._('simulator.name')}
      className="min-h-11"
      value={name}
      errorId={refused ? 'simulator.error-name' : undefined}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}

function SaveButton({ saving }: { readonly saving: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <TapButton type="submit" disabled={saving} aria-busy={saving} className="justify-self-start">
      {i18n._('simulator.save')}
    </TapButton>
  );
}

function useSubmit(send: () => void) {
  const [submitted, setSubmitted] = useState(false);
  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    setSubmitted(true);
    send();
  };
  return { submitted, submit };
}

function StudyForm({
  study,
  canSave,
  saving,
  onChange,
  onSave,
  reading,
}: Omit<StudyEditorProps, 'onBack'> & {
  readonly reading: StudyReading;
}): ReactNode {
  const name = studyNameSchema.safeParse(study.name);
  const { submitted, submit } = useSubmit(() => {
    if (canSave && !saving && name.success && reading.inputs !== null) {
      onSave({ name: name.data, inputs: reading.inputs });
    }
  });
  return (
    <form noValidate onSubmit={submit} className="grid grid-cols-1 gap-4">
      <NameField
        name={study.name}
        refused={submitted && !name.success}
        onChange={(typed) => {
          onChange({ ...study, name: typed });
        }}
      />
      <StudyFields
        draft={study.draft}
        problems={reading.problems}
        showMissing={submitted}
        onChange={(field, text) => {
          onChange({ ...study, draft: { ...study.draft, [field]: text } });
        }}
      />
      {canSave && <SaveButton saving={saving} />}
    </form>
  );
}

export function StudyEditor({ onBack, ...form }: StudyEditorProps): ReactNode {
  const { i18n } = useLingui();
  const reading = readStudy(form.study.draft);
  const results = reading.inputs === null ? null : calculateStudy(reading.inputs);
  return (
    <div className="grid grid-cols-1 gap-4">
      <TapButton variant="outline" className="justify-self-start" disabled={form.saving} onClick={onBack}>
        {i18n._('simulator.back')}
      </TapButton>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <StudyForm {...form} reading={reading} />
        <StudyResultsPanel results={results} />
      </div>
      {results !== null && (
        <p aria-hidden="true" className="bg-background sticky bottom-0 border-t py-2 text-sm font-semibold lg:hidden">
          {i18n._('simulator.result-profit-day')}: <Money amount={results.profitPerDay} />
        </p>
      )}
    </div>
  );
}
