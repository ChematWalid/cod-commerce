import { type StoreScope, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { localMinuteOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { EditorDialog } from '../../../components/editor-dialog';
import { useDetailForm } from '../../hooks/use-detail-form';
import { FIELD_ERROR_IDS, scheduleFormErrors } from '../../model/forms';
import { isoOfLocalInput } from '../../model/format';
import { scheduleOrder } from '../../writes';

interface ScheduleDialogProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  /** The callback time already set, to start from. */
  readonly scheduledAt: string | null;
  readonly onClose: () => void;
}

/** Sets or moves the callback time of an order. */
export function ScheduleDialog({ scope, orderId, scheduledAt, onClose }: ScheduleDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { form, errors, errorId, pending, change, onSave } = useDetailForm({
    initial: { when: scheduledAt === null ? '' : localMinuteOf(new Date(scheduledAt)) },
    errorsOf: ({ when }) => scheduleFormErrors(when),
    write: ({ when }) => scheduleOrder(scope, orderId, isoOfLocalInput(when) ?? ''),
    doneId: 'order-ops.detail-scheduled',
    onClose,
  });
  return (
    <EditorDialog
      titleId="order-ops.detail-schedule-title"
      testId="order-detail-schedule-dialog"
      pending={pending}
      errorId={errorId}
      onSave={onSave}
      onClose={onClose}
    >
      <TextField
        type="datetime-local"
        label={i18n._('order-ops.detail-schedule-when')}
        className="min-h-11"
        value={form.when}
        disabled={pending}
        errorId={errors.has('date') ? FIELD_ERROR_IDS.date : undefined}
        onChange={(event) => {
          change({ when: event.target.value });
        }}
      />
    </EditorDialog>
  );
}
