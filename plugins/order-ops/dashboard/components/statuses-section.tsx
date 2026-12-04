import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button, EmptyState } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { ADD_STATUS_TEST_ID, LABEL_STATUSES_TEST_ID, STATUS_EMPTY_TEST_ID, STATUS_LIST_TEST_ID } from '../constants';
import type { CustomStatusDto, OrderSettingsDto } from '../dto';
import { type DialogTarget, editorOf, NEW_STATUS_FORM, statusFormOf } from '../model/forms';
import { useCustomStatuses } from '../queries';
import { ReadState } from './form-fields';
import { SettingsSwitch } from './settings-switch';
import { StatusDialog } from './status-dialog';
import { StatusTable } from './status-table';

interface StatusesSectionProps {
  readonly scope: StoreScope | null;
  readonly settings: OrderSettingsDto | undefined;
  readonly canEdit: boolean;
}

function AddStatusButton({ onAdd }: { readonly onAdd: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Button type="button" data-testid={ADD_STATUS_TEST_ID} className="min-h-11" onClick={onAdd}>
      {i18n._('order-ops.status-add')}
    </Button>
  );
}

interface StatusListProps extends Omit<StatusesSectionProps, 'settings'> {
  readonly onOpen: (target: DialogTarget<CustomStatusDto>) => void;
}

function StatusList({ scope, canEdit, onOpen }: StatusListProps): ReactNode {
  const { i18n } = useLingui();
  const statuses = useCustomStatuses(scope);
  if (!statuses.isSuccess) {
    return <ReadState failed={statuses.isError} onRetry={() => void statuses.refetch()} />;
  }
  if (statuses.data.length === 0) {
    return (
      <EmptyState
        data-testid={STATUS_EMPTY_TEST_ID}
        size="compact"
        title={i18n._('order-ops.status-empty-title')}
        description={i18n._('order-ops.status-empty-body')}
      >
        {canEdit && (
          <AddStatusButton
            onAdd={() => {
              onOpen('new');
            }}
          />
        )}
      </EmptyState>
    );
  }
  return (
    <>
      {canEdit && (
        <div className="flex justify-end">
          <AddStatusButton
            onAdd={() => {
              onOpen('new');
            }}
          />
        </div>
      )}
      <StatusTable scope={scope} statuses={statuses.data} canEdit={canEdit} onEdit={onOpen} />
    </>
  );
}

/** Custom statuses: the "Use label statuses" switch, the list or its empty state, and the create/edit dialog. */
export function StatusesSection({ scope, settings, canEdit }: StatusesSectionProps): ReactNode {
  const [target, setTarget] = useState<DialogTarget<CustomStatusDto>>(null);
  const editor = editorOf(target, NEW_STATUS_FORM, statusFormOf);
  return (
    <div className="grid gap-4" data-testid={STATUS_LIST_TEST_ID}>
      <SettingsSwitch
        scope={scope}
        field="useLabelStatuses"
        settings={settings}
        canEdit={canEdit}
        labelId="order-ops.use-label-statuses"
        hintId="order-ops.use-label-statuses-hint"
        testId={LABEL_STATUSES_TEST_ID}
      />
      <StatusList scope={scope} canEdit={canEdit} onOpen={setTarget} />
      {editor !== null && (
        <StatusDialog
          key={editor.id ?? 'new'}
          scope={scope}
          editor={editor}
          onClose={() => {
            setTarget(null);
          }}
        />
      )}
    </div>
  );
}
