import { Modal, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type LocationView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { DIALOG_TEST_ID, LOCATION_ACTION_IDS } from '../constants';
import { useConsolidate } from '../hooks/use-consolidate';
import { Problem } from './atoms';

interface ConsolidateDialogProps {
  readonly scope: StoreScope | null;
  readonly location: LocationView;
  readonly onClose: () => void;
}

export function ConsolidateDialog({ scope, location, onClose }: ConsolidateDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { start, remaining, isRunning, error } = useConsolidate(scope, location.id, onClose);
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._(LOCATION_ACTION_IDS.consolidate)}
      description={i18n._('inventory.consolidate-body', { name: isolateName(location.name) })}
      closeLabel={i18n._('inventory.cancel')}
      submit={{ label: i18n._(LOCATION_ACTION_IDS.consolidate), pending: isRunning, onSubmit: start }}
      onClose={onClose}
    >
      <p aria-live="polite" className="text-sm">
        {remaining !== null && remaining > 0 && i18n._('inventory.consolidate-left', { count: remaining })}
      </p>
      <Problem error={error} />
    </Modal>
  );
}
