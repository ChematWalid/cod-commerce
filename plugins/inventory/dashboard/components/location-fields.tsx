import { SelectField, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { LOCATION_KINDS, WILAYAS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, Switch } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { KIND_LABEL_IDS } from '../constants';
import type { LocationForm } from '../model/locations';

const NO_WILAYA = 'none';

interface LocationFieldsProps {
  readonly form: LocationForm;
  readonly problems: Partial<Record<'name' | 'address', string>>;
  readonly onChange: (change: Partial<LocationForm>) => void;
}

function PlaceChoices({ form, onChange }: LocationFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const language = i18n.locale.startsWith('ar') ? 'ar' : 'fr';
  return (
    <div className="flex flex-wrap gap-4">
      <SelectField
        label={i18n._('inventory.location-kind')}
        value={form.kind}
        choices={LOCATION_KINDS.map((value) => ({ value, label: i18n._(KIND_LABEL_IDS[value]) }))}
        onChange={(value) => {
          onChange({ kind: LOCATION_KINDS.find((kind) => kind === value) ?? form.kind });
        }}
      />
      <SelectField
        label={i18n._('inventory.location-wilaya')}
        value={form.wilayaCode === '' ? NO_WILAYA : form.wilayaCode}
        choices={[
          { value: NO_WILAYA, label: i18n._('inventory.location-no-wilaya') },
          ...WILAYAS.map(({ code, names }) => ({ value: code, label: `${code} ${names?.[language] ?? ''}` })),
        ]}
        onChange={(value) => {
          onChange({ wilayaCode: WILAYAS.find(({ code }) => code === value)?.code ?? '' });
        }}
      />
    </div>
  );
}

export function LocationFields(props: LocationFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const shipsId = useId();
  const { form, problems, onChange } = props;
  return (
    <div className="grid gap-4">
      <TextField
        className="min-h-11"
        label={i18n._('inventory.location-name')}
        errorId={problems.name}
        value={form.name}
        onChange={(event) => {
          onChange({ name: event.target.value });
        }}
      />
      <PlaceChoices {...props} />
      <TextField
        className="min-h-11"
        label={i18n._('inventory.location-address')}
        errorId={problems.address}
        value={form.address}
        onChange={(event) => {
          onChange({ address: event.target.value });
        }}
      />
      <div className="flex min-h-11 items-center gap-3">
        <Switch
          id={shipsId}
          checked={form.shipsFromHere}
          onCheckedChange={(shipsFromHere) => {
            onChange({ shipsFromHere });
          }}
        />
        <Label htmlFor={shipsId}>{i18n._('inventory.location-ships')}</Label>
      </div>
    </div>
  );
}
