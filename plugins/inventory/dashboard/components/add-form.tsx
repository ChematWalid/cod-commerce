import { type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { INVENTORY_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { STOCK_KEYS } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { useLocationPick } from '../hooks/use-locations';
import { useRequestKey } from '../hooks/use-request-key';
import {
  addBodyOf,
  type AddErrors,
  addErrorsOf,
  type AddField,
  type AddFields,
  type AddForm as AddFormState,
  appliedToAll,
  fieldsOf,
  NO_FIELDS,
  receivesUnits,
} from '../model/add-form';
import { atLocation } from '../model/locations';
import type { PickedProduct } from '../queries';
import { AddFieldsRow } from './add-fields';
import { ItemName, Problem, Sku } from './atoms';
import { LocationPickField } from './location-pick';
import { WalletSwitch } from './wallet-switch';

const NO_ERRORS = {};

const shownFields = (held: ReadonlySet<string>): ReadonlySet<AddField> =>
  new Set<AddField>([
    'quantity',
    ...(held.has(STOCK_KEYS.editPrices) ? (['price'] as const) : []),
    ...(held.has(STOCK_KEYS.editLowStock) ? (['lowQuantity'] as const) : []),
  ]);

interface ForAllProps {
  readonly shown: ReadonlySet<AddField>;
  readonly onApply: (fields: AddFields) => void;
}

function ForAll({ shown, onApply }: ForAllProps): ReactNode {
  const { i18n } = useLingui();
  const [fields, setFields] = useState(NO_FIELDS);
  return (
    <AddFieldsRow
      legend={i18n._('inventory.for-all')}
      shown={shown}
      fields={fields}
      errors={NO_ERRORS}
      onChange={setFields}
    >
      <div>
        <TapButton
          variant="outline"
          onClick={() => {
            onApply(fields);
          }}
        >
          {i18n._('inventory.apply-to-all')}
        </TapButton>
      </div>
    </AddFieldsRow>
  );
}

function useAddStock(scope: StoreScope | null, held: ReadonlySet<string>, onSaved: () => void) {
  const places = useLocationPick(scope, held);
  const keyOf = useRequestKey();
  const [form, setForm] = useState<AddFormState>({});
  const [errors, setErrors] = useState<AddErrors>({});
  const [isFromWallet, setIsFromWallet] = useState(true);
  const [isEmpty, setIsEmpty] = useState(false);
  const { save, isSaving, error } = useItemWrite(scope, 'inventory.added', onSaved);
  const submit = (): void => {
    const found = addErrorsOf(form);
    const body = atLocation(addBodyOf(form, isFromWallet), places.location);
    const isNothing = body.inventories.length === 0;
    const hasErrors = Object.keys(found).length > 0;
    setErrors(found);
    setIsEmpty(!hasErrors && isNothing);
    if (hasErrors || isNothing) return;
    save({ path: INVENTORY_ROUTES.batch, body, idempotencyKey: keyOf(body) });
  };
  const wallet = { isOn: isFromWallet, onChange: setIsFromWallet };
  return { form, setForm, wallet, places, errors, isEmpty, isSaving, error, submit };
}

function VariantLegend({ name, sku }: { readonly name: string; readonly sku: string }): ReactNode {
  return (
    <>
      <ItemName>{name}</ItemName> <Sku sku={sku} />
    </>
  );
}

interface FormEndProps {
  readonly isEmpty: boolean;
  readonly isSaving: boolean;
  readonly error: Error | null;
  readonly onSubmit: () => void;
}

function FormEnd({ isEmpty, isSaving, error, onSubmit }: FormEndProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <p role="alert" className="text-destructive text-sm empty:hidden">
        {isEmpty ? i18n._('inventory.nothing-to-add') : ''}
      </p>
      <Problem error={error} />
      <div>
        <TapButton disabled={isSaving} aria-busy={isSaving} onClick={onSubmit}>
          {i18n._('inventory.add')}
        </TapButton>
      </div>
    </>
  );
}

interface AddFormProps {
  readonly scope: StoreScope | null;
  readonly held: ReadonlySet<string>;
  readonly product: PickedProduct;
  readonly onSaved: () => void;
}

export function AddForm({ scope, held, product, onSaved }: AddFormProps): ReactNode {
  const { form, setForm, wallet, places, errors, isEmpty, isSaving, error, submit } = useAddStock(scope, held, onSaved);
  const shown = shownFields(held);
  const { variants } = product;
  const variantIds = variants.map(({ id }) => id);
  return (
    <div className="grid grid-cols-1 gap-4">
      <LocationPickField {...places} />
      {variants.length > 1 && (
        <ForAll
          shown={shown}
          onApply={(fields) => {
            setForm(appliedToAll(form, variantIds, fields));
          }}
        />
      )}
      {variants.map(({ id, name, sku }) => (
        <AddFieldsRow
          key={id}
          legend={<VariantLegend name={name} sku={sku} />}
          shown={shown}
          fields={fieldsOf(form, id)}
          errors={errors[id] ?? NO_ERRORS}
          onChange={(fields) => {
            setForm({ ...form, [id]: fields });
          }}
        />
      ))}
      {receivesUnits(form) && held.has(STOCK_KEYS.viewPrices) && <WalletSwitch {...wallet} />}
      <FormEnd isEmpty={isEmpty} isSaving={isSaving || places.isUnready} error={error} onSubmit={submit} />
    </div>
  );
}
