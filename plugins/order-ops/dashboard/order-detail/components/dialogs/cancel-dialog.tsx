import { type CancelAnswers, CancelParcelQuestionSlot, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';
import { NeverSentHint } from '../../../components/never-sent-hint';
import { EditorDialog } from '../../../components/editor-dialog';
import type { CancelReasonDto } from '../../../dto';
import { useCancelReasons, useOrderSettings } from '../../../queries';
import { useDetailForm } from '../../hooks/use-detail-form';
import { type CancelForm, cancelFormErrors } from '../../model/forms';
import { cancelOrder } from '../../writes';
import { FormField } from './form-field';
import { SelectField } from './select-field';

const NO_REASON = '';

const asksNoteOf = (reasons: readonly CancelReasonDto[], reasonId: string): boolean =>
  reasons.find((reason) => reason.id === reasonId)?.askForNote ?? false;

interface CancelDialogProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  readonly awaitsAnswer: boolean;
  readonly onChanged: () => void;
  readonly onClose: () => void;
}

type CancelFormProps = Pick<CancelDialogProps, 'scope' | 'orderId' | 'onClose'> & {
  readonly answers: CancelAnswers;
};

/** The business's active reasons and whether it requires one (its own setting, read from the server). */
function useCancelForm({ scope, orderId, answers, onClose }: CancelFormProps) {
  const { neverSentParcelIds, onCancelled } = answers;
  const reasons = (useCancelReasons(scope).data ?? []).filter((reason) => !reason.archived);
  const reasonRequired = useOrderSettings(scope).data?.requireCancelReason ?? false;
  const form = useDetailForm<CancelForm>({
    initial: { reasonId: NO_REASON, note: '' },
    errorsOf: (next) => cancelFormErrors(next, { reasonRequired, noteAsked: asksNoteOf(reasons, next.reasonId) }),
    write: async (next) => {
      await cancelOrder(scope, orderId, {
        cancelReasonId: next.reasonId === NO_REASON ? null : next.reasonId,
        note: next.note.trim() === '' ? null : next.note.trim(),
        ...(neverSentParcelIds.length === 0 ? {} : { neverSentParcelIds }),
      });
      onCancelled();
    },
    doneId: 'order-ops.detail-canceled',
    onClose,
  });
  return { ...form, reasons };
}

/** Cancels an order: the business's active reasons (required when its setting says so) and a note when one asks. */
function CancelFormDialog(props: CancelFormProps): ReactNode {
  const { form, errors, errorId, pending, change, onSave, reasons } = useCancelForm(props);
  return (
    <EditorDialog
      titleId="order-ops.detail-cancel-title"
      saveId="order-ops.detail-cancel-confirm"
      closeId="order-ops.detail-cancel-keep"
      testId="order-detail-cancel-dialog"
      pending={pending}
      errorId={errorId}
      onSave={onSave}
      onClose={props.onClose}
    >
      <NeverSentHint count={props.answers.neverSentParcelIds.length} />
      {props.answers.notice}
      <SelectField
        labelId="order-ops.detail-cancel-reason"
        emptyId="order-ops.detail-cancel-no-reason"
        options={reasons.map((reason) => ({ value: reason.id, label: reason.name }))}
        value={form.reasonId}
        disabled={pending}
        refused={errors.has('reason') ? 'reason' : undefined}
        onValue={(reasonId) => {
          change({ reasonId });
        }}
      />
      {asksNoteOf(reasons, form.reasonId) && (
        <FormField
          labelId="order-ops.detail-cancel-note"
          value={form.note}
          disabled={pending}
          refused={errors.has('note') ? 'note' : undefined}
          onValue={(note) => {
            change({ note });
          }}
        />
      )}
    </EditorDialog>
  );
}

export function CancelDialog({ scope, orderId, awaitsAnswer, onChanged, onClose }: CancelDialogProps): ReactNode {
  return (
    <CancelParcelQuestionSlot {...{ scope, orderId, awaitsAnswer, onChanged, onClose }}>
      {(answers) => <CancelFormDialog {...{ scope, orderId, answers, onClose }} />}
    </CancelParcelQuestionSlot>
  );
}
