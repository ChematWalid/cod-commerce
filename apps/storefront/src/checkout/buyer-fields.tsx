import type { StorefrontLocale } from '@cod/shared';
import type { Dispatch, ReactNode } from 'react';
import { CommuneSelect, TextField, WilayaSelect } from './cod-form-fields';
import type { CodFormLabels } from './cod-form-labels';
import { type CheckoutErrorKey, type FormAction, type FormState, isRequired } from './form-state';
import { useCommunes, useProvinces } from './use-provinces';

export interface BuyerFieldsProps {
  readonly locale: StorefrontLocale;
  readonly labels: CodFormLabels;
  readonly state: FormState;
  readonly dispatch: Dispatch<FormAction>;
}

export type TextFieldName = 'name' | 'phone' | 'address' | 'note';

type TextFieldsProps = BuyerFieldsProps & { readonly fields: readonly TextFieldName[] };

export function PlaceFields({ locale, labels, state, dispatch }: BuyerFieldsProps): ReactNode {
  const { values, errors } = state;
  const provinces = useProvinces();
  const towns = useCommunes(values.provinceCode);
  const errorText = (key: CheckoutErrorKey | undefined): string | undefined =>
    key === undefined ? undefined : labels.errors[key];
  return (
    <>
      <WilayaSelect
        locale={locale}
        label={labels.wilaya}
        provinces={provinces}
        value={values.provinceCode}
        error={errorText(errors.wilaya)}
        onSelect={(provinceCode) => {
          dispatch({ type: 'selectWilaya', provinceCode });
        }}
        onBlur={() => {
          dispatch({ type: 'blur', field: 'wilaya' });
        }}
      />
      <CommuneSelect
        locale={locale}
        label={labels.commune}
        deskAvailable={labels.deskAvailable}
        towns={towns}
        value={values.commune}
        error={errorText(errors.commune)}
        onSelect={(commune) => {
          dispatch({ type: 'selectCommune', commune });
        }}
        onBlur={() => {
          dispatch({ type: 'blur', field: 'commune' });
        }}
      />
    </>
  );
}

export function TextFields({ labels, state, dispatch, fields }: TextFieldsProps): ReactNode {
  return fields.map((field) => {
    const key = state.errors[field];
    return (
      <TextField
        key={field}
        field={field}
        label={labels[field]}
        value={state.values[field]}
        required={isRequired(field, state)}
        error={key === undefined ? undefined : labels.errors[key]}
        onEdit={(value) => {
          dispatch({ type: 'edit', field, value });
        }}
        onBlur={() => {
          dispatch({ type: 'blur', field });
        }}
      />
    );
  });
}
