import { type StoreScope, TapButton, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import type { LocationView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { LOCATIONS_PAGE_TEST_ID, STOCK_KEYS } from '../constants';
import { type LocationAction, openFirst } from '../model/locations';
import { useLocations } from '../queries';
import { ConsolidateDialog } from './consolidate-dialog';
import { LoadError, LoadingRows } from './list-states';
import { LocationConfirmDialog } from './location-confirm-dialog';
import { LocationFormDialog } from './location-form-dialog';
import { LocationsList } from './locations-list';

interface Opened {
  readonly action: LocationAction | 'add';
  readonly location: LocationView | null;
}

interface OpenedDialogProps {
  readonly scope: StoreScope | null;
  readonly opened: Opened;
  readonly onClose: () => void;
}

function OpenedDialog({ scope, opened: { action, location }, onClose }: OpenedDialogProps): ReactNode {
  if (action === 'add' || action === 'edit' || location === null) {
    return <LocationFormDialog {...{ scope, location, onClose }} />;
  }
  if (action === 'consolidate') return <ConsolidateDialog {...{ scope, location, onClose }} />;
  return <LocationConfirmDialog {...{ scope, action, location, onClose }} />;
}

function AddLocation({ onAdd }: { readonly onAdd: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div>
      <TapButton onClick={onAdd}>{i18n._('inventory.location-add')}</TapButton>
    </div>
  );
}

export function LocationsScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const held = useHeldPermissions(scope);
  const list = useLocations(scope, true);
  const [opened, setOpened] = useState<Opened | null>(null);
  const rights = { canManage: held.has(STOCK_KEYS.manageLocations), canMove: held.has(STOCK_KEYS.transfer) };
  const retry = () => void list.refetch();
  if (list.data === undefined) {
    return list.isError ? <LoadError error={list.error} onRetry={retry} /> : <LoadingRows />;
  }
  return (
    <div data-testid={LOCATIONS_PAGE_TEST_ID} className="@container grid grid-cols-1 gap-4">
      {rights.canManage && (
        <AddLocation
          onAdd={() => {
            setOpened({ action: 'add', location: null });
          }}
        />
      )}
      {list.isError && <LoadError error={list.error} onRetry={retry} />}
      <LocationsList
        locations={openFirst(list.data.locations)}
        rights={rights}
        onOpen={(action, location) => {
          setOpened({ action, location });
        }}
      />
      {opened !== null && (
        <OpenedDialog
          scope={scope}
          opened={opened}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
    </div>
  );
}
