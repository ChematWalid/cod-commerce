import { SelectField, type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { LOCATIONS_KEY } from '../constants';
import { useOpenLocations } from '../queries';

const ORIGIN = 'origin';
const FEWEST_TO_CHOOSE_FROM = 2;

interface LocationFieldProps {
  readonly scope: StoreScope | null;
  /** Null: where the parcel left from. */
  readonly value: string | null;
  readonly onChoose: (locationId: string | null) => void;
}

/** Where the good units go, for a member who sees the store's locations, once it has several. */
export function LocationField({ scope, value, onChoose }: LocationFieldProps): ReactNode {
  const { i18n } = useLingui();
  const isSeen = useHeldPermissions(scope).has(LOCATIONS_KEY);
  const { data: locations = [], isError } = useOpenLocations(scope, isSeen);
  if (isError) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {i18n._('returns.locations-failed')}
      </p>
    );
  }
  if (locations.length < FEWEST_TO_CHOOSE_FROM) return null;
  const choices = [
    { value: ORIGIN, label: i18n._('returns.location-origin') },
    ...locations.map(({ id, name }) => ({ value: id, label: name })),
  ];
  return (
    <div className="grid gap-1">
      <SelectField
        label={i18n._('returns.location')}
        value={value ?? ORIGIN}
        choices={choices}
        onChange={(next) => {
          onChoose(next === ORIGIN ? null : next);
        }}
      />
      <p className="text-muted-foreground text-xs">{i18n._('returns.location-hint')}</p>
    </div>
  );
}
