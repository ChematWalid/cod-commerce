import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { CANCEL_NOTE_MAX_LENGTH } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, RadioGroup, RadioGroupItem, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import type { CancelReasonDto } from '../dto';
import { cancelFormMissing, noteOf } from '../model/cancel-form';
import { useCancelReasons, useOrderSettings } from '../queries';

/** The cancel reason and note a dialog collects, and what the business's policy still lacks of them. */
export interface CancelFormControl {
  readonly reasons: readonly CancelReasonDto[];
  readonly reasonId: string | undefined;
  readonly note: string;
  readonly chosen: CancelReasonDto | undefined;
  readonly setReasonId: (reasonId: string) => void;
  readonly setNote: (note: string) => void;
  /** True while a required reason, or the note its reason asks for, is missing. */
  readonly missing: boolean;
  /** The note to send, or none. */
  readonly noteToSend: string | undefined;
}

/** The business's live cancel reasons and its "reason required" setting, with the dialog's own choice of them. */
export function useCancelForm(scope: StoreScope | null): CancelFormControl {
  const reasons = (useCancelReasons(scope).data ?? []).filter((reason) => !reason.archived);
  const required = useOrderSettings(scope).data?.requireCancelReason ?? false;
  const [reasonId, setReasonId] = useState<string>();
  const [note, setNote] = useState('');
  const chosen = reasons.find((reason) => reason.id === reasonId);
  return {
    reasons,
    reasonId,
    note,
    chosen,
    setReasonId,
    setNote,
    missing: cancelFormMissing({ required, hasReasons: reasons.length > 0, chosen, note }),
    noteToSend: noteOf(chosen, note),
  };
}

/** One radio per live reason, then the note when the chosen reason asks for one. Nothing when there are no reasons. */
export function CancelReasonFields({ form }: { readonly form: CancelFormControl }): ReactNode {
  const { i18n } = useLingui();
  const baseId = useId();
  if (form.reasons.length === 0) return null;
  return (
    <>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{i18n._('order-ops.cancel-order-reason')}</legend>
        <RadioGroup value={form.reasonId ?? ''} onValueChange={form.setReasonId}>
          {form.reasons.map((reason) => (
            <div key={reason.id} className="flex min-h-8 items-center gap-2">
              <RadioGroupItem id={`${baseId}-${reason.id}`} value={reason.id} />
              <Label htmlFor={`${baseId}-${reason.id}`} className="font-normal">
                <bdi>{reason.name}</bdi>
              </Label>
            </div>
          ))}
        </RadioGroup>
      </fieldset>
      {form.chosen?.askForNote === true && (
        <div className="grid gap-2">
          <Label htmlFor={`${baseId}-note`}>{i18n._('order-ops.cancel-order-note')}</Label>
          <Textarea
            id={`${baseId}-note`}
            rows={3}
            maxLength={CANCEL_NOTE_MAX_LENGTH}
            value={form.note}
            onChange={(event) => {
              form.setNote(event.target.value);
            }}
          />
        </div>
      )}
    </>
  );
}
