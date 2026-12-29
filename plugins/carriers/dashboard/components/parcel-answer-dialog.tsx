import { type StoreScope, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { DISPATCH_ROUTES, type DoubtAnswer, type ParcelDoubtView, type SettledDoubtView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@vendure/dashboard';
import { type ReactNode, type SyntheticEvent, useState } from 'react';
import { answerBodyOf, missingNumbersOf, NO_NUMBERS, type NumbersForm, settledMessageOf } from '../model/parcel-doubt';
import { useCarrierWrite } from '../queries';

interface ParcelAnswerDialogProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  readonly doubt: ParcelDoubtView;
  readonly answer: DoubtAnswer;
  readonly onClose: () => void;
  readonly onAnswered: (settled: SettledDoubtView) => void;
  readonly onChanged: () => void;
}

const TEXT_IDS = {
  neverSent: { title: 'carriers.doubt-never-sent-title', hint: 'carriers.doubt-never-sent-hint' },
  carrierHasIt: { title: 'carriers.doubt-has-it-title', hint: 'carriers.doubt-has-it-hint' },
} as const;

export const ANSWER_LABEL_IDS = {
  neverSent: 'carriers.doubt-never-sent',
  carrierHasIt: 'carriers.doubt-has-it',
} as const;

const NUMBER_FIELDS = [
  { key: 'trackingNumber', labelId: 'carriers.shipment-tracking-number', needs: 'needsTrackingNumber' },
  { key: 'carrierParcelId', labelId: 'carriers.doubt-carrier-parcel-id', needs: 'needsCarrierParcelId' },
] as const;

function useAnswer({ scope, orderId, doubt, answer, onAnswered, onChanged }: ParcelAnswerDialogProps) {
  const [form, setForm] = useState<NumbersForm>(NO_NUMBERS);
  const [isChecked, setIsChecked] = useState(false);
  const write = useCarrierWrite(scope);
  const missing = answer === 'carrierHasIt' ? missingNumbersOf(doubt, form) : [];
  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    setIsChecked(true);
    if (missing.length > 0) return;
    const path = DISPATCH_ROUTES.settleDoubt.replace(':id', orderId);
    const done = (settled: unknown) => settledMessageOf(settled as SettledDoubtView);
    const body = answerBodyOf(doubt, answer, form);
    write.mutate(
      { path, method: 'POST', body, done },
      {
        onSuccess: (settled) => {
          onAnswered(settled as SettledDoubtView);
        },
        onSettled: onChanged,
      },
    );
  };
  return { form, setForm, missing: isChecked ? missing : [], submit, isPending: write.isPending };
}

function AnswerForm(props: ParcelAnswerDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { doubt, answer, onClose } = props;
  const { form, setForm, missing, submit, isPending } = useAnswer(props);
  const fields = answer === 'carrierHasIt' ? NUMBER_FIELDS.filter(({ needs }) => doubt[needs]) : [];
  return (
    <form className="grid gap-4" noValidate onSubmit={submit}>
      {fields.map(({ key, labelId }) => (
        <TextField
          key={key}
          label={i18n._(labelId)}
          dir="ltr"
          autoComplete="off"
          errorId={missing.includes(key) ? 'carriers.doubt-number-missing' : undefined}
          value={form[key]}
          onChange={(event) => {
            setForm({ ...form, [key]: event.target.value });
          }}
        />
      ))}
      <DialogFooter>
        <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
          {i18n._('carriers.cancel')}
        </Button>
        <Button type="submit" className="min-h-11" disabled={isPending} aria-busy={isPending}>
          {i18n._(ANSWER_LABEL_IDS[answer])}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ParcelAnswerDialog(props: ParcelAnswerDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { answer, onClose } = props;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{i18n._(TEXT_IDS[answer].title)}</DialogTitle>
          <DialogDescription>{i18n._(TEXT_IDS[answer].hint)}</DialogDescription>
        </DialogHeader>
        <AnswerForm {...props} />
      </DialogContent>
    </Dialog>
  );
}
