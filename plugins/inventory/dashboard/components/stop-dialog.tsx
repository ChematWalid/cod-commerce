import { Modal } from '@cod/plugin-merchant-shell/shell-api';
import { INVENTORY_ROUTES, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { Problem } from './atoms';
import type { ItemDialogProps } from './dialog-props';

export function StopDialog({ scope, item, onClose }: ItemDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { save, isSaving, error } = useItemWrite(scope, 'inventory.stopped', onClose);
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.stop-title', { name: isolateName(item.name) })}
      description={i18n._('inventory.stop-body')}
      closeLabel={i18n._('inventory.stop-keep')}
      submit={{
        label: i18n._('inventory.stop-confirm'),
        destructive: true,
        pending: isSaving,
        onSubmit: () => {
          save({ path: routeOf(INVENTORY_ROUTES.stopCounting, item.id) });
        },
      }}
      onClose={onClose}
    >
      <Problem error={error} />
    </Modal>
  );
}
