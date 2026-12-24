import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { CARRIER_ROUTES, type CarrierAccountDetails, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type RefObject, useEffect, useRef, useState } from 'react';
import {
  type AccountForm,
  createBodyOf,
  errorsOfRefusal,
  type FormErrors,
  formErrorsOf,
  formOfAccount,
  newAccountForm,
  updateBodyOf,
} from '../model/account-form';
import { savedMessageOf } from '../model/account-state';
import { type FormSystem, nameIn } from '../model/catalogue';
import { type CarrierWrite, useCarrierWrite } from '../queries';

export interface AccountFormInput {
  readonly scope: StoreScope | null;
  readonly system: FormSystem;
  /** The account being edited; null while connecting. */
  readonly account: CarrierAccountDetails | null;
  readonly onClose: () => void;
}

/**
 * Focus goes to the form's first control when it replaces the catalogue, and to the first refused input after each
 * refused save.
 */
function useFormFocus(errors: FormErrors): RefObject<HTMLFormElement | null> {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('input, [role="combobox"]')?.focus();
  }, []);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  return form;
}

/** The draft of the connect and edit form and its save. A failed save keeps everything that was typed. */
export function useAccountForm({ scope, system, account, onClose }: AccountFormInput) {
  const { i18n } = useLingui();
  const [before] = useState<AccountForm>(() => (account === null ? newAccountForm() : formOfAccount(account)));
  const [form, setForm] = useState(before);
  const [errors, setErrors] = useState<FormErrors>({});
  const write = useCarrierWrite(scope, { silent: true });
  const ref = useFormFocus(errors);
  const requestOf = (): CarrierWrite => {
    if (account !== null) {
      const path = CARRIER_ROUTES.account.replace(':id', account.id);
      return { path, method: 'PATCH', body: updateBodyOf(form, before), done: savedMessageOf('carriers.toast-saved') };
    }
    const name = isolateName(nameIn(system.names, i18n.locale));
    const done = savedMessageOf('carriers.toast-connected', { name });
    return { path: CARRIER_ROUTES.accounts, method: 'POST', body: createBodyOf(form, system), done };
  };
  const submit = (): void => {
    const found = formErrorsOf(form, account === null ? 'connect' : 'edit');
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (account !== null && Object.keys(updateBodyOf(form, before)).length === 0) {
      onClose();
      return;
    }
    write.mutate(requestOf(), {
      onSuccess: onClose,
      onError: (error) => {
        setErrors(errorsOfRefusal(error, system.fields));
      },
    });
  };
  const change = (next: Partial<AccountForm>): void => {
    setForm((current) => ({ ...current, ...next }));
  };
  return { ref, before, form, errors, change, submit, pending: write.isPending, failure: write.error };
}
