import { useLingui } from '@lingui/react';
import { Button, Input, Label } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { SpamApiError } from '../model/errors';
import { useSpamWrite } from '../queries';

/** The typed number, whether the server refused it as no phone, and the add itself. */
function useAddPhone() {
  const [phone, setPhone] = useState('');
  const [invalid, setInvalid] = useState(false);
  const write = useSpamWrite();
  const add = (): void => {
    write.mutate(
      { path: '/spam/allowed-phones', method: 'POST', body: { phone } },
      {
        onSuccess: () => {
          setPhone('');
          setInvalid(false);
        },
        onError: (error) => {
          setInvalid(error instanceof SpamApiError && error.status === 400);
        },
      },
    );
  };
  return { phone, setPhone, invalid, add, pending: write.isPending };
}

/** Adds a number the business never holds; the server reads any format and says when it is no phone. */
export function AddAllowedPhone(): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const errorId = useId();
  const form = useAddPhone();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        form.add();
      }}
    >
      <div className="grid w-full gap-1 sm:w-64">
        <Label htmlFor={id}>{i18n._('spam.allowed-phone-label')}</Label>
        <Input
          id={id}
          type="tel"
          dir="ltr"
          required
          autoComplete="off"
          value={form.phone}
          aria-invalid={form.invalid}
          aria-describedby={form.invalid ? errorId : undefined}
          onChange={(event) => {
            form.setPhone(event.target.value);
          }}
        />
        {form.invalid && (
          <p id={errorId} className="text-destructive text-xs">
            {i18n._('spam.allowed-phone-invalid')}
          </p>
        )}
      </div>
      <Button type="submit" variant="outline" disabled={form.pending || form.phone.trim() === ''}>
        {i18n._('spam.allowed-phone-add')}
      </Button>
    </form>
  );
}
