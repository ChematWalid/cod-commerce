import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type LabelFile, TRACKING_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { errorMessageIdOf } from '../model/errors';
import { useTrackingWrite } from '../queries';
import { Modal } from './modal';

interface LabelsDialogProps {
  readonly scope: StoreScope | null;
  readonly ids: readonly string[];
  readonly onClose: () => void;
}

/** Makes one PDF of the labels and offers it as a link (a popup opened after the answer would be blocked). */
export function LabelsDialog({ scope, ids, onClose }: LabelsDialogProps): ReactNode {
  const { i18n } = useLingui();
  const write = useTrackingWrite<LabelFile>(scope);
  const make = () => {
    write.mutate({ path: TRACKING_ROUTES.labels, method: 'POST', body: { ids: [...ids] } });
  };
  return (
    <Modal
      title={i18n._('tracking.labels-title')}
      description={i18n._('tracking.labels-body', { count: ids.length })}
      closeLabel={i18n._('tracking.close')}
      submit={
        write.data === undefined
          ? { label: i18n._('tracking.labels-make'), pending: write.isPending, onSubmit: make }
          : undefined
      }
      onClose={onClose}
    >
      {write.isError && (
        <p role="alert" className="text-destructive text-sm">
          {i18n._(errorMessageIdOf(write.error))}
        </p>
      )}
      {write.data !== undefined && (
        <Button
          className="min-h-11"
          nativeButton={false}
          render={<a href={write.data.url} target="_blank" rel="noreferrer" />}
        >
          {i18n._('tracking.labels-open')}
        </Button>
      )}
    </Modal>
  );
}
