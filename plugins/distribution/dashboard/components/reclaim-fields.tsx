import { DISTRIBUTION_LIMITS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, Switch } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { SWITCH_TARGET } from '../constants';
import type { FormErrors, SettingsForm } from '../model/settings-form';
import { NumberField } from './number-field';

interface ReclaimFieldsProps {
  readonly form: SettingsForm;
  readonly errors: FormErrors;
  readonly disabled: boolean;
  readonly onChange: (change: Partial<SettingsForm>) => void;
}

function ReclaimSwitch({ form, disabled, onChange }: Omit<ReclaimFieldsProps, 'errors'>): ReactNode {
  const { i18n } = useLingui();
  const switchId = useId();
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="grid gap-0.5">
        <Label htmlFor={switchId}>{i18n._('distribution.reclaim-label')}</Label>
        <p className="text-muted-foreground text-xs">{i18n._('distribution.reclaim-hint')}</p>
      </div>
      <Switch
        id={switchId}
        className={`shrink-0 ${SWITCH_TARGET}`}
        checked={form.reclaimOn}
        disabled={disabled}
        onCheckedChange={(reclaimOn) => {
          onChange({ reclaimOn });
        }}
      />
    </div>
  );
}

/** Take back untouched orders: the switch, the minutes (only while on) and how many hand-overs before a flag. */
export function ReclaimFields({ form, errors, disabled, onChange }: ReclaimFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const { reclaimMinutes: minutes, maxHops: hops } = DISTRIBUTION_LIMITS;
  return (
    <div className="grid gap-4">
      <ReclaimSwitch form={form} disabled={disabled} onChange={onChange} />
      {form.reclaimOn && (
        <NumberField
          label={i18n._('distribution.reclaim-minutes')}
          hint={i18n._('distribution.reclaim-minutes-hint', { min: minutes.min, max: minutes.max })}
          value={form.reclaimMinutes}
          error={errors.reclaimMinutes}
          disabled={disabled}
          onChange={(reclaimMinutes) => {
            onChange({ reclaimMinutes });
          }}
        />
      )}
      <NumberField
        label={i18n._('distribution.max-hops')}
        hint={i18n._('distribution.max-hops-hint', { min: hops.min, max: hops.max })}
        value={form.maxHops}
        error={errors.maxHops}
        disabled={disabled}
        onChange={(maxHops) => {
          onChange({ maxHops });
        }}
      />
    </div>
  );
}
