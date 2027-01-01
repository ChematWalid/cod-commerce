import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type LocationView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { LOCATION_ACTION_IDS } from '../constants';
import { actionsOf, type LocationAction, type LocationRights } from '../model/locations';

export interface LocationListProps {
  readonly locations: readonly LocationView[];
  readonly rights: LocationRights;
  readonly onOpen: (action: LocationAction, location: LocationView) => void;
}

function LocationMenu({
  location,
  actions,
  onOpen,
}: LocationListProps & { readonly location: LocationView; readonly actions: readonly LocationAction[] }): ReactNode {
  const { i18n } = useLingui();
  const label = i18n._('inventory.more-of', { name: isolateName(location.name) });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="icon" variant="ghost" className="size-11" aria-label={label} />}>
        ⋮
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((action) => (
          <DropdownMenuItem
            key={action}
            className="min-h-11"
            variant={action === 'close' ? 'destructive' : 'default'}
            onClick={() => {
              onOpen(action, location);
            }}
          >
            {i18n._(LOCATION_ACTION_IDS[action])}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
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
      {more.length > 0 && <LocationMenu {...props} actions={more} />}
    </div>
  );
}
