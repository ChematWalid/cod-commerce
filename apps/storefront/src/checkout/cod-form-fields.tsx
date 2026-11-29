import type { CheckoutField, Province, StorefrontLocale, Town, WilayaCode } from '@cod/shared';
import type { ReactNode } from 'react';
import type { CommuneChoice } from './form-state';
import type { GeoLoad } from './use-provinces';

/** A place name in the store's language: Arabic for an Arabic store, the Latin name otherwise. */
function placeName(locale: StorefrontLocale, place: { name: string; arabicName: string }): string {
  return locale === 'ar' ? place.arabicName : place.name;
}

function FieldError({ field, error }: { field: CheckoutField; error: string | undefined }): ReactNode {
  if (error === undefined) return null;
  return (
    <span className="field-error" id={`${field}-error`} role="alert">
      {error}
    </span>
  );
}

/** The accessibility attributes of a field that may show an error. */
function errorAttributes(field: CheckoutField, error: string | undefined) {
  return error === undefined ? {} : { 'aria-invalid': true, 'aria-describedby': `${field}-error` };
}

export interface TextFieldProps {
  readonly field: 'name' | 'phone' | 'address' | 'note';
  readonly label: string;
  readonly value: string;
  readonly error: string | undefined;
  readonly onEdit: (value: string) => void;
  readonly onBlur: () => void;
}

const AUTOCOMPLETE: Readonly<Record<TextFieldProps['field'], string>> = {
  name: 'name',
  phone: 'tel',
  address: 'street-address',
  note: 'off',
};

/** One text field with its label and error; the phone gets a phone keyboard, the note a text area. */
export function TextField({ field, label, value, error, onEdit, onBlur }: TextFieldProps): ReactNode {
  const shared = {
    name: field,
    value,
    autoComplete: AUTOCOMPLETE[field],
    onBlur,
    ...errorAttributes(field, error),
  };
  return (
    <label data-field={field}>
      <span>{label}</span>
      {field === 'note' ? (
        <textarea
          {...shared}
          onChange={(event) => {
            onEdit(event.target.value);
          }}
        />
      ) : (
        <input
          {...shared}
          type={field === 'phone' ? 'tel' : 'text'}
          inputMode={field === 'phone' ? 'tel' : undefined}
          dir={field === 'phone' ? 'ltr' : undefined}
          onChange={(event) => {
            onEdit(event.target.value);
          }}
        />
      )}
      <FieldError field={field} error={error} />
    </label>
  );
}

export interface WilayaSelectProps {
  readonly locale: StorefrontLocale;
  readonly label: string;
  readonly provinces: GeoLoad<readonly Province[]>;
  readonly value: WilayaCode | null;
  readonly error: string | undefined;
  readonly onSelect: (code: WilayaCode | null) => void;
}

/** The wilayas the store delivers to, from the geo data; nothing to choose until they load. */
export function WilayaSelect({ locale, label, provinces, value, error, onSelect }: WilayaSelectProps): ReactNode {
  const list = provinces.status === 'ready' ? provinces.data : [];
  return (
    <label data-field="wilaya">
      <span>{label}</span>
      <select
        name="wilaya"
        value={value ?? ''}
        disabled={list.length === 0}
        {...errorAttributes('wilaya', error)}
        onChange={(event) => {
          onSelect(list.find((province) => province.code === event.target.value)?.code ?? null);
        }}
      >
        <option value="">{label}</option>
        {list.map((province) => (
          <option key={province.code} value={province.code}>
            {`${province.code} - ${placeName(locale, province)}`}
          </option>
        ))}
      </select>
      <FieldError field="wilaya" error={error} />
    </label>
  );
}

export interface CommuneSelectProps {
  readonly locale: StorefrontLocale;
  readonly label: string;
  /** Appended to a commune that has a carrier desk ("(desk available)"). */
  readonly deskAvailable: string;
  readonly towns: GeoLoad<readonly Town[]>;
  readonly value: CommuneChoice | null;
  readonly error: string | undefined;
  readonly onSelect: (commune: CommuneChoice | null) => void;
}

function communeOf(town: Town): CommuneChoice {
  return { townOns: String(town.codeOns), isStopdesk: town.isStopdesk, isHomeDelivery: town.isHomeDelivery };
}

/** The communes of the chosen wilaya, a desk-equipped one labelled so; disabled until a wilaya's communes load. */
export function CommuneSelect(props: CommuneSelectProps): ReactNode {
  const { locale, label, deskAvailable, towns, value, error, onSelect } = props;
  const list = towns.status === 'ready' ? towns.data : [];
  return (
    <label data-field="commune">
      <span>{label}</span>
      <select
        name="commune"
        value={value?.townOns ?? ''}
        disabled={list.length === 0}
        {...errorAttributes('commune', error)}
        onChange={(event) => {
          const town = list.find((candidate) => String(candidate.codeOns) === event.target.value);
          onSelect(town === undefined ? null : communeOf(town));
        }}
      >
        <option value="">{label}</option>
        {list.map((town) => (
          <option key={town.codeOns} value={String(town.codeOns)}>
            {town.isStopdesk ? `${placeName(locale, town)} ${deskAvailable}` : placeName(locale, town)}
          </option>
        ))}
      </select>
      <FieldError field="commune" error={error} />
    </label>
  );
}
