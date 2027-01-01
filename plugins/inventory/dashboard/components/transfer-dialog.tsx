import { Modal, SelectField, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, LOCATION_ROUTES, type StockPlaceView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { DIALOG_TEST_ID } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { useRequestKey } from '../hooks/use-request-key';
import { firstTransferOf, type TransferForm, transferBodyOf } from '../model/transfer-form';
import { Problem } from './atoms';
import type { ItemDialogProps } from './dialog-props';

interface TransferFieldsProps {
  readonly places: readonly StockPlaceView[];
  readonly form: TransferForm;
  readonly errorId: string | undefined;
  readonly onChange: (change: Partial<TransferForm>) => void;
}

function Ends({ places, form, onChange }: Omit<TransferFieldsProps, 'errorId'>): ReactNode {
  const { i18n } = useLingui();
  const choices = places.map(({ locationId, name, quantity }) => ({
    value: locationId,
    label: i18n._('inventory.place-with-units', { name: isolateName(name), count: quantity }),
  }));
  return (
    <div className="flex flex-wrap gap-4">
      <SelectField
        label={i18n._('inventory.transfer-from')}
        value={form.fromId}
        choices={choices}
        onChange={(fromId) => {
          onChange({ fromId });
        }}
      />
      <SelectField
        label={i18n._('inventory.transfer-to')}
        value={form.toId}
        choices={choices}
        onChange={(toId) => {
          onChange({ toId });
        }}
      />
    </div>
  );
}

function TransferFields({ places, form, errorId, onChange }: TransferFieldsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-4">
      <Ends places={places} form={form} onChange={onChange} />
      <TextField
        inputMode="numeric"
        autoComplete="off"
        dir="ltr"
        className="min-h-11"
        label={i18n._('inventory.transfer-units')}
        errorId={errorId}
        value={form.units}
        onChange={(event) => {
          onChange({ units: event.target.value });
        }}
      />
    </div>
  );
}

export function TransferDialog({ scope, item, onClose }: ItemDialogProps): ReactNode {
  const { i18n } = useLingui();
  const places = item.places ?? [];
  const [form, setForm] = useState(() => firstTransferOf(places));
  const [errorId, setErrorId] = useState<string | undefined>(undefined);
  const { save, isSaving, error } = useItemWrite(scope, 'inventory.transferred', onClose);
  const keyOf = useRequestKey();
  const submit = (): void => {
    const body = transferBodyOf(item.variantId, form);
    setErrorId(body === null ? 'inventory.transfer-invalid' : undefined);
    if (body !== null) save({ path: LOCATION_ROUTES.transfer, body, idempotencyKey: keyOf(body) });
  };
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.transfer-title', { name: isolateName(item.name) })}
      description={i18n._('inventory.transfer-body')}
      closeLabel={i18n._('inventory.cancel')}
      submit={{ label: i18n._('inventory.transfer'), pending: isSaving, onSubmit: submit }}
      onClose={onClose}
    >
      <TransferFields
        places={places}
        form={form}
        errorId={errorId}
        onChange={(change) => {
          setForm({ ...form, ...change });
        }}
      />
      <Problem error={error} />
    </Modal>
  );
}
