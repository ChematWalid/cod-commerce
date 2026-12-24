import { type StoreScope, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { type CarrierAccountDetails, type CarrierField, WILAYAS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { savedSecretOf } from '../model/account-form';
import { nameIn } from '../model/catalogue';
import { isForbidden } from '../model/errors';
import { useActiveMembers } from '../queries';
import { ChoiceField } from './choice-field';

interface AdapterFieldProps {
  readonly field: CarrierField;
  readonly value: string;
  readonly errorId: string | undefined;
  /** The account being edited; null while connecting. */
  readonly account: CarrierAccountDetails | null;
  readonly scope: StoreScope | null;
  readonly onChange: (value: string) => void;
}

// The stock stylesheet ignores `dir` on an RTL page; addresses and keys read left to right.
const LTR = { direction: 'ltr' } as const;

function WilayaField({ field, value, errorId, onChange }: AdapterFieldProps): ReactNode {
  const { i18n } = useLingui();
  const language = i18n.locale.split(/[-_]/)[0] === 'ar' ? 'ar' : 'fr';
  const choices = WILAYAS.map(({ code, names }) => ({ value: code, label: names?.[language] ?? code }));
  const label = nameIn(field.label, i18n.locale);
  return <ChoiceField label={label} value={value} choices={choices} errorId={errorId} onChange={onChange} />;
}

/** The team member who delivers. Without the team permission the list cannot be read, and the form says so. */
function MemberField({ field, value, errorId, account, scope, onChange }: AdapterFieldProps): ReactNode {
  const { i18n } = useLingui();
  const members = useActiveMembers(scope);
  const choices = (members.data ?? []).map((member) => ({
    value: member.administratorId,
    label: member.name ?? member.email,
  }));
  const current = account?.assignee;
  if (current !== null && current !== undefined && !choices.some((choice) => choice.value === current.id)) {
    choices.push({ value: current.id, label: current.name ?? i18n._('carriers.assignee-gone') });
  }
  const failure = isForbidden(members.error) ? 'carriers.members-forbidden' : 'carriers.members-failed';
  const note = members.isError ? i18n._(failure) : members.isPending ? i18n._('carriers.loading') : undefined;
  const label = nameIn(field.label, i18n.locale);
  return (
    <ChoiceField
      label={label}
      value={value}
      choices={choices}
      errorId={errorId}
      note={note}
      disabled={members.isLoading}
      onChange={onChange}
    />
  );
}

/** A typed input. A credential is never prefilled: a stored one only says that it is saved (D5104). */
function InputField({ field, value, errorId, account, onChange }: AdapterFieldProps): ReactNode {
  const { i18n } = useLingui();
  const saved = field.group === 'credential' ? savedSecretOf(account?.credentials[field.key]) : null;
  const isSecret = field.kind === 'secret';
  const label = nameIn(field.label, i18n.locale);
  return (
    <TextField
      label={field.required ? label : i18n._('carriers.optional', { label })}
      type={isSecret ? 'password' : field.kind === 'url' ? 'url' : 'text'}
      autoComplete="off"
      spellCheck={false}
      style={isSecret || field.kind === 'url' ? LTR : undefined}
      maxLength={field.maxLength}
      aria-required={field.required && saved === null}
      {...(saved === null ? {} : { hint: i18n._(saved.id, saved.values) })}
      errorId={errorId}
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}

/** One input of the carrier's connect form, by its kind (D5103). */
export function AdapterField(props: AdapterFieldProps): ReactNode {
  if (props.field.kind === 'member') return <MemberField {...props} />;
  if (props.field.kind === 'wilaya') return <WilayaField {...props} />;
  return <InputField {...props} />;
}
