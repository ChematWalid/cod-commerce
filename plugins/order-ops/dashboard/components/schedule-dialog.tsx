import { useLingui } from '@lingui/react';
import { Input, Label } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { SCHEDULE_DIALOG_TEST_ID } from '../constants';
import type { OrderRowView } from '../model/order-row-view';
import { scheduleBoundsOf, scheduleDateOf } from '../model/schedule-input';
import { ActionDialog } from './action-dialog';
import { OrderLabel } from './order-label';

interface ScheduleDialogProps {
  readonly row: OrderRowView;
  /** Resolves true when the callback was scheduled. */
  readonly onSchedule: (scheduleDate: string) => Promise<boolean>;
  readonly onClose: () => void;
}

/** The callback's date and time, limited to the future up to the most the API takes. */
function ScheduleField({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const { min, max } = scheduleBoundsOf(new Date());
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{i18n._('order-ops.schedule-at')}</Label>
      <Input
        id={id}
        type="datetime-local"
        min={min}
        max={max}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <p className="text-muted-foreground text-xs">{i18n._('order-ops.schedule-hint')}</p>
    </div>
  );
}

/** Asks when to call the buyer back; the order becomes Scheduled at that time (shown in the Callbacks tab). */
export function ScheduleDialog({ row, onSchedule, onClose }: ScheduleDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [value, setValue] = useState('');
  const [pending, setPending] = useState(false);
  const now = new Date();
  const scheduleDate = scheduleDateOf(value, now);
  const submit = (): void => {
    if (scheduleDate === null) return;
    setPending(true);
    void onSchedule(scheduleDate).then((done) => {
      setPending(false);
      if (done) onClose();
    });
  };
  return (
    <ActionDialog
      testId={SCHEDULE_DIALOG_TEST_ID}
      title={i18n._('order-ops.schedule-title')}
      description={<OrderLabel row={row} />}
      closeLabel={i18n._('order-ops.cancel')}
      submit={{
        label: i18n._('order-ops.schedule-confirm'),
        disabled: scheduleDate === null,
        pending,
        onSubmit: submit,
      }}
      onClose={onClose}
    >
      <ScheduleField value={value} onChange={setValue} />
    </ActionDialog>
  );
}
