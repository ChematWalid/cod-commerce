import { TapButton, RowMenu } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type LocationView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { LOCATION_ACTION_IDS } from '../constants';
import { actionsOf, type LocationAction, type LocationRights } from '../model/locations';

export interface LocationListProps {
  readonly locations: readonly LocationView[];
  readonly rights: LocationRights;
  readonly onOpen: (action: LocationAction, location: LocationView) => void;
}

export function LocationActions(props: LocationListProps & { readonly location: LocationView }): ReactNode {
  const { i18n } = useLingui();
  const { location, locations, rights, onOpen } = props;
  const actions = actionsOf(location, locations, rights);
  const more = actions.filter((action) => action !== 'edit');
  const name = isolateName(location.name);
  return (
    <div className="flex items-center justify-end gap-1">
      {actions.includes('edit') && (
        <TapButton
          variant="outline"
          aria-label={i18n._('inventory.location-edit-of', { name })}
          onClick={() => {
            onOpen('edit', location);
          }}
        >
          {i18n._(LOCATION_ACTION_IDS.edit)}
        </TapButton>
      )}
      <RowMenu
        labelId="inventory.more-of"
        name={location.name}
        actions={more}
        labelIds={LOCATION_ACTION_IDS}
        destructive="close"
        onChoose={(action) => {
          onOpen(action, location);
        }}
      />
    </div>
  );
}
