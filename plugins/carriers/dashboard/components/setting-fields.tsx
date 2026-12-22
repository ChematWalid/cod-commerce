import { TextField } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Label, RadioGroup, RadioGroupItem, Switch } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { type AccountForm, type FormErrors, NUMBER_KEYS, type NumberKey } from '../model/account-form';

const NUMBER_LABEL_IDS: Readonly<Record<NumberKey, string>> = {
  overweightAllowanceKg: 'carriers.overweight-allowance',
  overweightRate: 'carriers.overweight-rate',
  volumetricAllowance: 'carriers.volumetric-allowance',
};

interface SettingFieldsProps {
  readonly form: AccountForm;
  readonly errors: FormErrors;
  readonly validation: boolean;
  readonly volumetric: boolean;
  readonly onChange: (change: Partial<AccountForm>) => void;
}

function ToggleField({
  labelId,
  hintId,
  checked,
  onChange,
}: {
  readonly labelId: string;
  readonly hintId: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="flex min-h-11 items-start justify-between gap-3">
      <div className="grid gap-1">
        <Label htmlFor={id}>{i18n._(labelId)}</Label>
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {i18n._(hintId)}
        </p>
      </div>
      <Switch
        id={id}
        className="shrink-0"
        aria-describedby={`${id}-hint`}
        checked={checked}
        onCheckedChange={onChange}
      />
    </div>
  );
}

function OpeningField({ form, onChange }: Pick<SettingFieldsProps, 'form' | 'onChange'>): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">{i18n._('carriers.opening')}</legend>
      <RadioGroup
        value={form.openingAllowed ? 'allow' : 'refuse'}
        onValueChange={(next) => {
          onChange({ openingAllowed: next === 'allow' });
        }}
      >
        {(['allow', 'refuse'] as const).map((choice) => (
          <div key={choice} className="flex min-h-11 items-center gap-2">
            <RadioGroupItem id={`${id}-${choice}`} value={choice} />
            <Label htmlFor={`${id}-${choice}`} className="font-normal">
              {i18n._(choice === 'allow' ? 'carriers.opening-allow' : 'carriers.opening-refuse')}
            </Label>
          </div>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

/** The settings every carrier shares: dispatch, parcel opening and the weight fees. */
export function SettingFields({ form, errors, validation, volumetric, onChange }: SettingFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const numberKeys = NUMBER_KEYS.filter((key) => volumetric || key !== 'volumetricAllowance');
  return (
    <>
      {validation && (
        <ToggleField
          labelId="carriers.auto-validate"
          hintId="carriers.auto-validate-hint"
          checked={form.autoValidate}
          onChange={(autoValidate) => {
            onChange({ autoValidate });
          }}
        />
      )}
      <ToggleField
        labelId="carriers.opening-note"
        hintId="carriers.opening-note-hint"
        checked={form.writeOpeningNote}
        onChange={(writeOpeningNote) => {
          onChange({ writeOpeningNote });
        }}
      />
      <OpeningField form={form} onChange={onChange} />
      {numberKeys.map((key) => (
        <TextField
          key={key}
          label={i18n._('carriers.optional', { label: i18n._(NUMBER_LABEL_IDS[key]) })}
          inputMode="numeric"
          autoComplete="off"
          errorId={errors[key]}
          value={form[key]}
          onChange={(event) => {
            onChange({ [key]: event.target.value });
          }}
        />
      ))}
    </>
  );
}
