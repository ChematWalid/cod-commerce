import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { Modal, SelectField } from '@cod/plugin-merchant-shell/shell-api';
import { TRACKING_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { mayHaveSaved } from '../model/errors';
import { useLabelStatuses, useTrackingWrite } from '../queries';

const NO_LABEL = 'none';

interface LabelStatusDialogProps {
  readonly scope: StoreScope | null;
  readonly ids: readonly string[];
  readonly onClose: () => void;
}

/** Puts one of the business's labels on the chosen parcels, or takes theirs off. */
export function LabelStatusDialog({ scope, ids, onClose }: LabelStatusDialogProps): ReactNode {
  const { i18n } = useLingui();
  const statuses = useLabelStatuses(scope);
  const write = useTrackingWrite(scope);
  // A write without an answer closes too: its toast says so and the parcels are read again, so nothing is resent blind.
  const closeOnceSent = (_data: unknown, error: unknown) => {
    if (mayHaveSaved(error)) onClose();
  };
  const [chosen, setChosen] = useState(NO_LABEL);
  return (
    <Modal
      title={i18n._('tracking.label-status-title')}
      description={i18n._('tracking.label-status-body', { count: ids.length })}
      closeLabel={i18n._('tracking.go-back')}
      submit={{
        label: i18n._('tracking.label-status-save'),
        pending: write.isPending,
        onSubmit: () => {
          const body = { ids: [...ids], statusId: chosen === NO_LABEL ? null : chosen };
          write.mutate({ path: TRACKING_ROUTES.labelStatus, method: 'PUT', body }, { onSettled: closeOnceSent });
        },
      }}
      onClose={onClose}
    >
      <SelectField
        label={i18n._('tracking.label-status')}
        value={chosen}
        choices={[
          { value: NO_LABEL, label: i18n._('tracking.label-status-none') },
          ...(statuses.data ?? []).map(({ id, name }) => ({ value: id, label: name })),
        ]}
        disabled={statuses.isPending}
        onChange={setChosen}
      />
    </Modal>
  );
}
