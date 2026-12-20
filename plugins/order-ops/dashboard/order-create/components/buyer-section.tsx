import { type StoreScope, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr, WILAYAS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useMemo } from 'react';
import { wilayaNameOf } from '../../order-detail/model/buyer';
import type { FormBinding } from '../hooks/use-order-form';
import type { DeliveryType } from '../model/form';
import { PHONE_EXAMPLE } from '../constants';
import { useCommunes, useStopdeskCommunes } from '../queries';
import { DeliveryTypeField } from './delivery-type-field';
import { FormSelect, type FormSelectOption } from './form-select';

/** What an edit may still change (the server's `editReach`): the rest of the buyer block is shown but locked. */
export interface BuyerLocks {
  readonly contact: boolean;
  readonly destination: boolean;
}

interface BuyerSectionProps {
  readonly binding: FormBinding;
  readonly scope: StoreScope | null;
  readonly locks: BuyerLocks;
}

const isArabic = (language: string): boolean => language.split(/[-_]/)[0] === 'ar';

/** The commune choices of the place: the geo data for a home delivery, the store's stop desks for a desk. */
function useCommuneOptions(scope: StoreScope | null, wilayaCode: string, type: DeliveryType, language: string) {
  const home = useCommunes(type === 'home' ? wilayaCode : '');
  const desks = useStopdeskCommunes(scope, wilayaCode, type === 'stopdesk');
  const query = type === 'home' ? home : desks;
  const options: readonly FormSelectOption[] = (query.data ?? []).map((commune) => ({
    value: String(commune.codeOns),
    label: isArabic(language) ? commune.arabicName : commune.name,
  }));
  return { options, loading: wilayaCode !== '' && query.isPending, failed: query.isError };
}

const useWilayaOptions = (locale: string): readonly FormSelectOption[] =>
  useMemo(
    () =>
      WILAYAS.map((wilaya) => ({ value: wilaya.code, label: `${wilaya.code} - ${wilayaNameOf(wilaya.code, locale)}` })),
    [locale],
  );

function PlaceFields({ binding, scope, locks }: BuyerSectionProps): ReactNode {
  const { i18n } = useLingui();
  const { form, patch, errorOf, touch } = binding;
  const wilayas = useWilayaOptions(i18n.locale);
  const communes = useCommuneOptions(scope, form.wilayaCode, form.deliveryType, i18n.locale);
  const noDesks = form.deliveryType === 'stopdesk' && !communes.loading && communes.options.length === 0;
  return (
    <>
      <FormSelect
        labelId="order-ops.form-wilaya"
        emptyId="order-ops.form-wilaya-empty"
        options={wilayas}
        value={form.wilayaCode}
        disabled={locks.destination}
        errorId={errorOf('wilaya')}
        onValue={(wilayaCode) => {
          patch({ wilayaCode, communeOns: '' });
        }}
        onBlur={touch('wilaya')}
      />
      <FormSelect
        labelId="order-ops.form-commune"
        emptyId={communes.loading ? 'order-ops.loading' : 'order-ops.form-commune-empty'}
        options={communes.options}
        value={form.communeOns}
        disabled={locks.destination || form.wilayaCode === ''}
        errorId={communes.failed ? 'order-ops.error-load' : errorOf('commune')}
        hintId={noDesks && form.wilayaCode !== '' ? 'order-ops.form-no-stopdesk' : undefined}
        onValue={(communeOns) => {
          patch({ communeOns });
        }}
        onBlur={touch('commune')}
      />
    </>
  );
}

function ContactFields({ binding, locks }: Pick<BuyerSectionProps, 'binding' | 'locks'>): ReactNode {
  const { i18n } = useLingui();
  const { form, patch, errorOf, touch } = binding;
  return (
    <>
      <TextField
        label={i18n._('order-ops.form-name')}
        value={form.name}
        autoComplete="off"
        disabled={locks.contact}
        errorId={errorOf('name')}
        onChange={(event) => {
          patch({ name: event.target.value });
        }}
        onBlur={touch('name')}
      />
      <TextField
        label={i18n._('order-ops.form-phone')}
        hint={i18n._('order-ops.form-phone-hint', { phone: isolateLtr(PHONE_EXAMPLE) })}
        type="tel"
        dir="ltr"
        inputMode="tel"
        autoComplete="off"
        value={form.phone}
        disabled={locks.contact}
        errorId={errorOf('phone')}
        onChange={(event) => {
          patch({ phone: event.target.value });
        }}
        onBlur={touch('phone')}
      />
    </>
  );
}

function TextNotes({ binding, locks }: Pick<BuyerSectionProps, 'binding' | 'locks'>): ReactNode {
  const { i18n } = useLingui();
  const { form, patch, errorOf, touch } = binding;
  return (
    <>
      <div className="md:col-span-2">
        <TextField
          label={i18n._('order-ops.form-address')}
          value={form.address}
          disabled={locks.contact}
          errorId={errorOf('address')}
          onChange={(event) => {
            patch({ address: event.target.value });
          }}
          onBlur={touch('address')}
        />
      </div>
      <div className="md:col-span-2">
        <TextField
          label={i18n._('order-ops.form-note')}
          value={form.note}
          errorId={errorOf('note')}
          onChange={(event) => {
            patch({ note: event.target.value });
          }}
          onBlur={touch('note')}
        />
      </div>
    </>
  );
}

/** The buyer's name, phone, place and note: the block every order form shares. */
export function BuyerSection(props: BuyerSectionProps): ReactNode {
  const { binding, locks } = props;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <ContactFields binding={binding} locks={locks} />
      <div className="md:col-span-2">
        <DeliveryTypeField
          value={binding.form.deliveryType}
          disabled={locks.destination}
          onValue={(deliveryType) => {
            binding.patch({ deliveryType, communeOns: '' });
          }}
        />
      </div>
      <PlaceFields {...props} />
      <TextNotes binding={binding} locks={locks} />
    </div>
  );
}
