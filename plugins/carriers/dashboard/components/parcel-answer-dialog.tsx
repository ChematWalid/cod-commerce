import { TextField } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import {
  answerBodyOf,
  type AnswerOfDoubt,
  answerTextsOf,
  missingNumbersOf,
  NO_NUMBERS,
  type NumbersForm,
} from '../model/parcel-doubt';
import { ByHandAnswerForm } from './by-hand-form';
import { ParcelAnswerForm, type ParcelAnswerProps } from './parcel-answer-form';

const NUMBER_FIELDS = [
  { key: 'trackingNumber', labelId: 'carriers.shipment-tracking-number', needs: 'needsTrackingNumber' },
  { key: 'carrierParcelId', labelId: 'carriers.doubt-carrier-parcel-id', needs: 'needsCarrierParcelId' },
] as const;

function NumbersAnswerForm(props: ParcelAnswerProps & { readonly answer: AnswerOfDoubt }): ReactNode {
  const { i18n } = useLingui();
  const { doubt, answer } = props;
  const [form, setForm] = useState<NumbersForm>(NO_NUMBERS);
  const asksNumbers = answer === 'carrierHasIt';
  const missing = asksNumbers ? missingNumbersOf(doubt, form) : [];
  const fields = asksNumbers ? NUMBER_FIELDS.filter(({ needs }) => doubt[needs]) : [];
  return (
    <ParcelAnswerForm {...props} body={missing.length > 0 ? null : answerBodyOf(doubt, answer, form)}>
      {(isChecked) =>
        fields.map(({ key, labelId }) => (
          <TextField
            key={key}
            label={i18n._(labelId)}
            dir="ltr"
            autoComplete="off"
            errorId={isChecked && missing.includes(key) ? 'carriers.doubt-number-missing' : undefined}
            value={form[key]}
            onChange={(event) => {
              setForm({ ...form, [key]: event.target.value });
            }}
          />
        ))
      }
    </ParcelAnswerForm>
  );
}

export function ParcelAnswerDialog(props: ParcelAnswerProps): ReactNode {
  const { i18n } = useLingui();
  const { doubt, answer, onClose } = props;
  const { title, hint } = answerTextsOf(doubt, answer);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{i18n._(title)}</DialogTitle>
          <DialogDescription>{i18n._(hint)}</DialogDescription>
        </DialogHeader>
        {answer === 'handledByHand' ? (
          <ByHandAnswerForm {...props} />
        ) : (
          <NumbersAnswerForm {...props} answer={answer} />
        )}
      </DialogContent>
    </Dialog>
  );
}
