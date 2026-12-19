import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { EditorDialog } from '../../../components/editor-dialog';
import { useCustomStatuses } from '../../../queries';
import { useDetailForm } from '../../hooks/use-detail-form';
import { setOrderStatus } from '../../writes';
import { SelectField } from './select-field';

const NO_STATUS = '';

interface StatusDialogProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  readonly onClose: () => void;
}

/** Sets one of the business's own active order statuses on an order. */
export function OrderStatusDialog({ scope, orderId, onClose }: StatusDialogProps): ReactNode {
  const { i18n } = useLingui();
  const statuses = (useCustomStatuses(scope).data ?? []).filter((status) => status.kind === 'order' && status.isActive);
  const { form, errors, errorId, pending, change, onSave } = useDetailForm({
    initial: { name: NO_STATUS },
    errorsOf: ({ name }) => new Set(name === NO_STATUS ? ['status' as const] : []),
    write: ({ name }) => setOrderStatus(scope, orderId, name),
    doneId: 'order-ops.detail-status-set',
    onClose,
  });
  return (
    <EditorDialog
      titleId="order-ops.detail-status-title"
      testId="order-detail-status-dialog"
      pending={pending}
      errorId={errorId}
      onSave={onSave}
      onClose={onClose}
    >
      <SelectField
        labelId="order-ops.detail-status-field"
        emptyId="order-ops.detail-status-choose"
        options={statuses.map((status) => ({ value: status.name, label: status.name }))}
        value={form.name}
        disabled={pending}
        refused={errors.has('status') ? 'status' : undefined}
        onValue={(name) => {
          change({ name });
        }}
      />
      {statuses.length === 0 && (
        <p className="text-muted-foreground text-sm">{i18n._('order-ops.detail-status-none')}</p>
      )}
    </EditorDialog>
  );
}
