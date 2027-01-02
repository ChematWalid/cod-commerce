import { SelectField } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { UNPICKED_LOCATION } from '../constants';
import type { LocationPick } from '../hooks/use-locations';
import { LoadError } from './list-states';

interface LocationPickFieldProps extends LocationPick {
  readonly unpickedId?: string;
}

export function LocationPickField(props: LocationPickFieldProps): ReactNode {
  const { choices, location, pick, error, retry, unpickedId } = props;
  const { i18n } = useLingui();
  if (error !== null) return <LoadError error={error} onRetry={retry} />;
  if (choices.length === 0 || (location === undefined && unpickedId === undefined)) return null;
  const unpicked = unpickedId === undefined ? [] : [{ value: UNPICKED_LOCATION, label: i18n._(unpickedId) }];
  return (
    <SelectField
      label={i18n._('inventory.location')}
      value={location?.id ?? UNPICKED_LOCATION}
      choices={[...unpicked, ...choices.map(({ id, name }) => ({ value: id, label: name }))]}
      onChange={pick}
    />
  );
}
