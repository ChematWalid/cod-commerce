import { type StoreScope, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { CARRIER_ROUTES, type CarrierAccountDetails, isolateName, MONEY_MAX_DZD, wholeNumberOf } from '@cod/shared';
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
import { type RatesForm, ratesBodyOf, ratesFormOf } from '../model/rates-form';
import { useCarrierWrite } from '../queries';

interface RatesDialogProps {
  readonly scope: StoreScope | null;
  readonly account: CarrierAccountDetails;
  readonly onClose: () => void;
}

const RATE_LABEL_IDS = { home: 'carriers.rate-home', desk: 'carriers.rate-desk' } as const;
const NUMBER_ERROR_ID = 'carriers.field-number';

/** The draft of the two amounts and its save. */
function useRates({ scope, account, onClose }: RatesDialogProps) {
  const [form, setForm] = useState<RatesForm>(() => ratesFormOf(account.refundRates));
  const [invalid, setInvalid] = useState(false);
  const write = useCarrierWrite(scope);
  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    const body = ratesBodyOf(form);
    setInvalid(body === null);
    if (body === null) return;
    const path = CARRIER_ROUTES.refundRates.replace(':id', account.id);
    write.mutate({ path, method: 'PUT', body, done: { id: 'carriers.toast-rates' } }, { onSuccess: onClose });
  };
  return { form, setForm, invalid, submit, pending: write.isPending };
}

function RateInputs({
  form,
  invalid,
  onChange,
}: {
  readonly form: RatesForm;
  readonly invalid: boolean;
  readonly onChange: (form: RatesForm) => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (['home', 'desk'] as const).map((key) => (
    <TextField
      key={key}
      label={i18n._(RATE_LABEL_IDS[key])}
      inputMode="numeric"
      autoComplete="off"
      errorId={invalid && wholeNumberOf(form[key], MONEY_MAX_DZD) === undefined ? NUMBER_ERROR_ID : undefined}
      value={form[key]}
      onChange={(event) => {
        onChange({ ...form, [key]: event.target.value });
      }}
    />
  ));
}

/** What the carrier bills for a returned parcel; empty means the business default (D5106). */
export function RatesDialog(props: RatesDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { form, setForm, invalid, submit, pending } = useRates(props);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{i18n._('carriers.rates-title', { name: isolateName(props.account.name) })}</DialogTitle>
          <DialogDescription>{i18n._('carriers.rates-hint')}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" noValidate onSubmit={submit}>
          <RateInputs form={form} invalid={invalid} onChange={setForm} />
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" onClick={props.onClose}>
              {i18n._('carriers.cancel')}
            </Button>
            <Button type="submit" className="min-h-11" disabled={pending} aria-busy={pending}>
              {i18n._('carriers.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
