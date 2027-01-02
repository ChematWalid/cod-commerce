import { Modal } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, PACKAGING_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID } from '../constants';
import { useAdjust } from '../hooks/use-adjust';
import { AdjustFields } from './adjust-fields';
import { Problem } from './atoms';
import type { PackagingDialogProps } from './packaging-dialog-props';

export function PackagingAdjustDialog({ scope, packaging, onClose }: PackagingDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { fields, submit, isSaving, error } = useAdjust(scope, onClose, {
    path: routeOf(PACKAGING_ROUTES.adjust, packaging.id),
    bodyOf: (body) => body,
  });
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.adjust-title', { name: isolateName(packaging.name) })}
      description={i18n._('inventory.adjust-body')}
      closeLabel={i18n._('inventory.cancel')}
      submit={{ label: i18n._('inventory.save'), pending: isSaving, onSubmit: submit }}
      onClose={onClose}
    >
      <div className="grid gap-4">
        <AdjustFields
          {...fields}
          receivedHintId="inventory.packaging-hint-received"
          onHand={packaging.available}
          price={packaging.price}
        />
        <Problem error={error} />
      </div>
    </Modal>
  );
}
