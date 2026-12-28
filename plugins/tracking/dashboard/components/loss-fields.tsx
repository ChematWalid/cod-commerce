import { DateField } from '@cod/plugin-merchant-shell/shell-api';
import { PARCEL_END_REASON_MAX } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { businessDayOf } from '../model/end-correction';

interface ReasonFieldProps {
  readonly labelId: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}

export function ReasonField({ labelId, value, onChange }: ReasonFieldProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{i18n._(labelId)}</Label>
      <Textarea
        id={id}
        rows={3}
        required
        maxLength={PARCEL_END_REASON_MAX}
        aria-describedby={`${id}-hint`}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <p id={`${id}-hint`} className="text-muted-foreground text-xs">
        {i18n._('tracking.reason-hint')}
      </p>
    </div>
  );
}

interface LostDayFieldProps {
  readonly dispatchedAt: string | null;
  readonly value: string | undefined;
  readonly onChange: (value: string | undefined) => void;
}

/** The day the parcel was lost: from its dispatch to today. */
export function LostDayField({ dispatchedAt, value, onChange }: LostDayFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <DateField
      label={i18n._('tracking.lost-day')}
      value={value}
      min={dispatchedAt === null ? undefined : businessDayOf(new Date(dispatchedAt))}
      max={businessDayOf(new Date())}
      onChange={onChange}
    />
  );
}
