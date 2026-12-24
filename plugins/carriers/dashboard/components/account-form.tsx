import { TextField } from '@cod/plugin-merchant-shell/shell-api';
import { CARRIER_LIMITS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, DialogFooter } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ACCOUNT_FORM_TEST_ID } from '../constants';
import { type AccountFormInput, useAccountForm } from '../hooks/use-account-form';
import { fieldErrorKey, urlChanged } from '../model/account-form';
import { errorMessageIdOf } from '../model/errors';
import { AdapterField } from './adapter-field';
import { SettingFields } from './setting-fields';
import { WebhookSection } from './webhook-section';

type Draft = ReturnType<typeof useAccountForm>;

function NameField({ draft }: { readonly draft: Draft }): ReactNode {
  const { i18n } = useLingui();
  return (
    <TextField
      label={i18n._('carriers.optional', { label: i18n._('carriers.account-name') })}
      hint={i18n._('carriers.account-name-hint')}
      autoComplete="off"
      maxLength={CARRIER_LIMITS.accountNameMax}
      errorId={draft.errors['name']}
      value={draft.form.name}
      onChange={(event) => {
        draft.change({ name: event.target.value });
      }}
    />
  );
}

function AdapterFields({ draft, scope, system, account }: AccountFormInput & { readonly draft: Draft }): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {system.fields.map((field) => (
        <AdapterField
          key={field.key}
          field={field}
          scope={scope}
          account={account}
          value={draft.form.fields[field.key] ?? ''}
          errorId={draft.errors[fieldErrorKey(field.key)]}
          onChange={(value) => {
            draft.change({ fields: { ...draft.form.fields, [field.key]: value } });
          }}
        />
      ))}
      {account !== null && urlChanged(system.fields, draft.form, draft.before) && (
        <p role="status" className="bg-muted rounded-md border p-3 text-sm">
          {i18n._('carriers.url-changed')}
        </p>
      )}
    </>
  );
}

/** The one form of connect and edit, rendered from the adapter's fields. */
export function AccountFormBody(props: AccountFormInput): ReactNode {
  const { i18n } = useLingui();
  const draft = useAccountForm(props);
  return (
    <form
      ref={draft.ref}
      data-testid={ACCOUNT_FORM_TEST_ID}
      className="grid gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        draft.submit();
      }}
    >
      {props.system.connectOnly && (
        <p role="note" className="bg-muted rounded-md border p-3 text-sm">
          {i18n._('carriers.connect-only-notice')}
        </p>
      )}
      <AdapterFields {...props} draft={draft} />
      {props.system.webhook && <WebhookSection account={props.account} />}
      <NameField draft={draft} />
      <SettingFields
        form={draft.form}
        errors={draft.errors}
        validation={props.system.validation}
        volumetric={props.system.volumetric}
        onChange={draft.change}
      />
      {draft.failure !== null && (
        <p role="alert" className="text-destructive text-sm">
          {i18n._(errorMessageIdOf(draft.failure))}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" className="min-h-11" onClick={props.onClose}>
          {i18n._('carriers.cancel')}
        </Button>
        <Button type="submit" className="min-h-11" disabled={draft.pending} aria-busy={draft.pending}>
          {i18n._(props.account === null ? 'carriers.connect' : 'carriers.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}
