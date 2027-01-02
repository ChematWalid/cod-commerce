import { Modal, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { WalletView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { DIALOG_TEST_ID } from '../constants';
import { useSave } from '../hooks/use-save';
import { useWords } from '../hooks/use-words';
import { type EntrySpec, firstForm, readEntry, walletChoicesOf } from '../model/entry';
import { useWallets } from '../queries';
import { Problem } from './atoms';
import { EntryFields } from './entry-fields';
import { LoadError } from './list-states';

export interface EntryDialogProps {
  readonly scope: StoreScope | null;
  readonly spec: EntrySpec;
  readonly onClose: () => void;
  readonly onRefused?: (error: Error) => void;
  readonly children?: ReactNode;
}

const NO_WALLETS: readonly WalletView[] = [];

export function EntryDialog({ scope, spec, onClose, onRefused, children }: EntryDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { say } = useWords();
  const { fields } = spec;
  const [form, setForm] = useState(() => firstForm(fields, new Date()));
  const [isAsked, setIsAsked] = useState(false);
  const wallets = useWallets(fields.wallet === undefined ? null : scope);
  const { save, isSaving, error } = useSave(scope, { saved: { id: spec.savedId }, onSaved: onClose, onRefused });
  const choices = walletChoicesOf(fields, form, wallets.data?.wallets ?? NO_WALLETS);
  const { entry, problems } = readEntry(fields, form, choices);
  const submit = (): void => {
    setIsAsked(true);
    if (Object.keys(problems).length === 0) save(spec.write(entry));
  };
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={say(spec.title)}
      description={say(spec.body)}
      closeLabel={i18n._('finance.cancel')}
      submit={{ label: i18n._(spec.saveId), pending: isSaving, onSubmit: submit }}
      onClose={onClose}
    >
      <div className="grid grid-cols-1 gap-4">
        {children}
        {wallets.isError && <LoadError error={wallets.error} onRetry={() => void wallets.refetch()} />}
        <EntryFields
          asked={fields}
          form={form}
          choices={choices}
          problems={isAsked ? problems : {}}
          onChange={(change) => {
            setForm({ ...form, ...change });
          }}
        />
        <Problem error={error} />
      </div>
    </Modal>
  );
}
