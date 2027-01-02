import { Modal } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, PACKAGING_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID, PACKAGING_ACTION_IDS } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { Problem } from './atoms';
import type { PackagingDialogProps } from './packaging-dialog-props';

const ARCHIVE = {
  action: 'archive',
  bodyId: 'inventory.packaging-archive-body',
  doneId: 'inventory.packaging-archived',
};
const RESTORE = {
  action: 'restore',
  bodyId: 'inventory.packaging-restore-body',
  doneId: 'inventory.packaging-restored',
};

export function PackagingArchiveDialog({ scope, packaging, onClose }: PackagingDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { id, name, isArchived } = packaging;
  const { action, bodyId, doneId } = isArchived ? RESTORE : ARCHIVE;
  const { save, isSaving, error } = useItemWrite(scope, doneId, onClose);
  const label = i18n._(PACKAGING_ACTION_IDS[action as 'archive' | 'restore']);
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={label}
      description={i18n._(bodyId, { name: isolateName(name) })}
      closeLabel={i18n._('inventory.cancel')}
      submit={{
        label,
        pending: isSaving,
        onSubmit: () => {
          save({ path: routeOf(PACKAGING_ROUTES.one, id), method: 'PATCH', body: { isArchived: !isArchived } });
        },
      }}
      onClose={onClose}
    >
      <Problem error={error} />
    </Modal>
  );
}
