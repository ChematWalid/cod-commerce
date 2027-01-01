import { Modal, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, LOCATION_ROUTES, type LocationView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID, LOCATION_ACTION_IDS, LOCATION_CONFIRMS } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { Problem } from './atoms';

export interface LocationConfirmProps {
  readonly scope: StoreScope | null;
  readonly action: keyof typeof LOCATION_CONFIRMS;
  readonly location: LocationView;
  readonly onClose: () => void;
}

export function LocationConfirmDialog({ scope, action, location, onClose }: LocationConfirmProps): ReactNode {
  const { i18n } = useLingui();
  const { bodyId, doneId, route } = LOCATION_CONFIRMS[action];
  const { save, isSaving, error } = useItemWrite(scope, doneId, onClose);
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._(LOCATION_ACTION_IDS[action])}
      description={i18n._(bodyId, { name: isolateName(location.name) })}
      closeLabel={i18n._('inventory.cancel')}
      submit={{
        label: i18n._(LOCATION_ACTION_IDS[action]),
        destructive: action === 'close',
        pending: isSaving,
        onSubmit: () => {
          save({ path: routeOf(LOCATION_ROUTES[route], location.id) });
        },
      }}
      onClose={onClose}
    >
      <Problem error={error} />
    </Modal>
  );
}
