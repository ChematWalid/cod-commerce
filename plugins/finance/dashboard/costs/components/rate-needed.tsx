import { type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import type { WalletCurrency } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { Problem } from '../../components/atoms';
import { useSave } from '../../hooks/use-save';
import { useWords } from '../../hooks/use-words';
import { useForm } from '../hooks/use-form';
import { readRate } from '../model/rate-form';
import { RateField } from './rate-field';

interface RateNeededProps {
  readonly scope: StoreScope | null;
  readonly currency: WalletCurrency;
  readonly day: string;
  readonly onSet: () => void;
}

export function RateNeeded({ scope, currency, day, onSet }: RateNeededProps): ReactNode {
  const { i18n } = useLingui();
  const words = useWords();
  const { form, changeWith, submitWith, shown } = useForm(() => ({ rate: '' }));
  const saving = useSave(scope, { saved: { id: 'finance.rate-saved' }, onSaved: onSet });
  const { write, problems } = readRate({ ...form, currency, validFrom: day });
  return (
    <fieldset className="grid grid-cols-1 gap-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">{i18n._('finance.rate-from-day', { day: words.day(day) })}</legend>
      <RateField
        currency={currency}
        value={form.rate}
        problemId={shown(problems).rate}
        onChange={(rate) => {
          changeWith(saving)({ rate });
        }}
      />
      <Problem error={saving.error} />
      <div>
        <TapButton
          variant="outline"
          disabled={saving.isSaving}
          aria-busy={saving.isSaving}
          onClick={submitWith(problems, () => {
            saving.save(write);
          })}
        >
          {i18n._('finance.set-rate')}
        </TapButton>
      </div>
    </fieldset>
  );
}
