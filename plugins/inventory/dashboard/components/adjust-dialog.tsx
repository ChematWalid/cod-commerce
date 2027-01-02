import { Modal } from '@cod/plugin-merchant-shell/shell-api';
import { INVENTORY_ROUTES, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID } from '../constants';
import { useAdjust } from '../hooks/use-adjust';
import { useLocationPick } from '../hooks/use-locations';
import { atLocation, shelfAt } from '../model/locations';
import { AdjustFields } from './adjust-fields';
import { Problem } from './atoms';
import type { ItemDialogProps } from './dialog-props';
import { LocationPickField } from './location-pick';

export function AdjustDialog({ scope, held, item, onClose }: ItemDialogProps): ReactNode {
  const { i18n } = useLingui();
  const places = useLocationPick(scope, held);
  const { fields, submit, isSaving, error } = useAdjust(scope, onClose, {
    path: routeOf(INVENTORY_ROUTES.adjust, item.id),
    bodyOf: (body) => atLocation(body, places.location),
  });
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.adjust-title', { name: isolateName(item.name) })}
      description={i18n._('inventory.adjust-body')}
      closeLabel={i18n._('inventory.cancel')}
      submit={{ label: i18n._('inventory.save'), pending: isSaving || places.isUnready, onSubmit: submit }}
      onClose={onClose}
    >
      <div className="grid gap-4">
        <LocationPickField {...places} />
        <AdjustFields
          {...fields}
          receivedHintId="inventory.hint-received"
          onHand={shelfAt(item, places.location)}
          price={item.price}
        />
        <Problem error={error} />
      </div>
    </Modal>
  );
}
