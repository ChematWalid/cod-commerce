import { CANCEL_NOTE_MAX_LENGTH } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import type { BlockDialogModel } from '../model/block-dialog';
import { type CancelChoice, NO_CANCEL_REASON } from '../model/block-cancel';

interface BlockCancelFieldsProps {
  readonly model: Pick<BlockDialogModel, 'reasonRequired' | 'cancelReasons'>;
  readonly choice: CancelChoice;
  readonly onChoice: (choice: CancelChoice) => void;
}

type Reasons = BlockDialogModel['cancelReasons'];

/** The reasons to choose from; "No reason" only where none is required. */
function ReasonPicker({ model, choice, onChoice }: BlockCancelFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const chosen = model.cancelReasons.find((reason) => reason.id === choice.reasonId);
  const emptyId = model.reasonRequired ? 'customers.cancel-reason-choose' : 'customers.cancel-reason-none';
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{i18n._('customers.cancel-reason')}</Label>
      <Select
        value={choice.reasonId}
        onValueChange={(next) => {
          if (next !== null) onChoice({ ...choice, reasonId: next });
        }}
      >
        <SelectTrigger id={id} className="w-full" aria-required={model.reasonRequired}>
          <SelectValue>{chosen === undefined ? i18n._(emptyId) : <bdi>{chosen.name}</bdi>}</SelectValue>
        </SelectTrigger>
        <ReasonOptions reasons={model.cancelReasons} optional={!model.reasonRequired} />
      </Select>
    </div>
  );
}

function ReasonOptions({ reasons, optional }: { readonly reasons: Reasons; readonly optional: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <SelectContent>
      {optional && <SelectItem value={NO_CANCEL_REASON}>{i18n._('customers.cancel-reason-none')}</SelectItem>}
      {reasons.map((reason) => (
        <SelectItem key={reason.id} value={reason.id}>
          <bdi>{reason.name}</bdi>
        </SelectItem>
      ))}
    </SelectContent>
  );
}

/** The note a reason asks for. */
function NoteField({ choice, onChoice }: Omit<BlockCancelFieldsProps, 'model'>): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{i18n._('customers.cancel-note')}</Label>
      <Textarea
        id={id}
        rows={3}
        maxLength={CANCEL_NOTE_MAX_LENGTH}
        value={choice.note}
        onChange={(event) => {
          onChoice({ ...choice, note: event.target.value });
        }}
      />
    </div>
  );
}

/** The cancel reason of the orders a block cancels, and its note when the reason asks. Nothing without reasons. */
export function BlockCancelFields(props: BlockCancelFieldsProps): ReactNode {
  const { model, choice } = props;
  if (model.cancelReasons.length === 0) return null;
  const chosen = model.cancelReasons.find((reason) => reason.id === choice.reasonId);
  return (
    <>
      <ReasonPicker {...props} />
      {chosen?.askForNote === true && <NoteField choice={choice} onChoice={props.onChoice} />}
    </>
  );
}
