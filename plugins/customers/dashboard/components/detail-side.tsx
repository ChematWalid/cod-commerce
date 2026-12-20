import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import type { CustomerAddressView, CustomerDetailView } from '@cod/shared';
import { CUSTOMER_NOTE_MAX_LENGTH } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, Label, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { useCommuneNames, useCustomersWrite } from '../queries';
import { wilayaNameOf } from '../model/view';

function Section(props: { readonly title: string; readonly children: ReactNode }): ReactNode {
  return (
    <section className="bg-card grid gap-2 rounded-lg border p-4">
      <h2 className="text-base font-semibold">{props.title}</h2>
      {props.children}
    </section>
  );
}

/** The contact: the phone (masked unless the API says it may be seen) and where the buyer last ordered from. */
export function ContactSection({ customer }: { readonly customer: CustomerDetailView }): ReactNode {
  const { i18n } = useLingui();
  const { locale } = i18n;
  const communes = useCommuneNames(customer.wilayaCode, locale);
  const place = [
    wilayaNameOf(customer.wilayaCode, locale),
    customer.communeOns === null ? null : (communes.get(customer.communeOns) ?? String(customer.communeOns)),
  ].filter((part) => part !== null);
  return (
    <Section title={i18n._('customers.contact')}>
      <p>
        <LtrRun>{customer.phone}</LtrRun>
      </p>
      {place.length > 0 && (
        <p className="text-muted-foreground text-sm">
          <bdi>{place.join(' · ')}</bdi>
        </p>
      )}
    </Section>
  );
}

function AddressLine({ address }: { readonly address: CustomerAddressView }): ReactNode {
  const { i18n } = useLingui();
  const communes = useCommuneNames(address.wilayaCode, i18n.locale);
  const commune = communes.get(address.communeOns) ?? String(address.communeOns);
  const type = i18n._(address.deliveryType === 'stopdesk' ? 'customers.address-desk' : 'customers.address-home');
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
      <span className="[overflow-wrap:anywhere]">
        <bdi>{`${wilayaNameOf(address.wilayaCode, i18n.locale) ?? ''} · ${commune}`}</bdi> · {type}
      </span>
      <span className="text-muted-foreground text-xs">
        {i18n._('customers.address-used', { count: address.count })}
      </span>
    </li>
  );
}

/** The places the buyer used, with how often. */
export function AddressesSection({ addresses }: { readonly addresses: readonly CustomerAddressView[] }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Section title={i18n._('customers.addresses')}>
      {addresses.length === 0 ? (
        <p className="text-muted-foreground text-sm">{i18n._('customers.addresses-empty')}</p>
      ) : (
        <ul className="grid gap-2">
          {addresses.map((address) => (
            <AddressLine
              key={`${address.wilayaCode}-${String(address.communeOns)}-${address.deliveryType}`}
              address={address}
            />
          ))}
        </ul>
      )}
    </Section>
  );
}

/** The note's field; read-only for a viewer without the manage key. */
function NoteField(props: {
  readonly value: string;
  readonly readOnly: boolean;
  readonly onValue: (value: string) => void;
}): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <>
      <Label htmlFor={id} className="sr-only">
        {i18n._('customers.note')}
      </Label>
      <Textarea
        id={id}
        value={props.value}
        maxLength={CUSTOMER_NOTE_MAX_LENGTH}
        readOnly={props.readOnly}
        placeholder={i18n._('customers.note-placeholder')}
        onChange={(event) => {
          props.onValue(event.target.value);
        }}
      />
    </>
  );
}

interface NoteProps {
  readonly id: string;
  readonly note: string;
  readonly canManage: boolean;
}

/** The internal note: only the merchant's team sees it; saving needs the manage key (the server checks it again). */
export function NoteSection({ id, note, canManage }: NoteProps): ReactNode {
  const { i18n } = useLingui();
  const [draft, setDraft] = useState(note);
  const write = useCustomersWrite();
  return (
    <Section title={i18n._('customers.note')}>
      <NoteField value={draft} readOnly={!canManage} onValue={setDraft} />
      {canManage && (
        <Button
          className="w-fit"
          disabled={write.isPending || draft === note}
          aria-busy={write.isPending}
          onClick={() => {
            write.mutate({ kind: 'note', id, internalNote: draft });
          }}
        >
          {i18n._('customers.note-save')}
        </Button>
      )}
    </Section>
  );
}
