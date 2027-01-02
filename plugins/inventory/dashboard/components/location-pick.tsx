import { SelectField } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { LocationPick } from '../hooks/use-locations';
import { LoadError } from './list-states';

export function LocationPickField({ choices, location, pick, error, retry }: LocationPick): ReactNode {
  const { i18n } = useLingui();
  if (error !== null) return <LoadError error={error} onRetry={retry} />;
  if (location === undefined) return null;
  return (
    <SelectField
      label={i18n._('inventory.location')}
      value={location.id}
      choices={choices.map(({ id, name }) => ({ value: id, label: name }))}
      onChange={pick}
    />
  );
}
