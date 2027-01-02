import { Modal, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { ExchangeRateView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { Problem } from '../../components/atoms';
import { DayField } from '../../components/money-fields';
import { DIALOG_TEST_ID } from '../../constants';
import { useSave } from '../../hooks/use-save';
import { useForm } from '../hooks/use-form';
import { useToday } from '../hooks/use-today';
import { earliestRateDay, FOREIGN_CURRENCIES, type RateForm, type RateProblems, readRate } from '../model/rate-form';
import { CurrencyField } from '../../components/currency-field';
import { RateField } from './rate-field';

interface RateDialogProps {
  readonly scope: StoreScope | null;
  readonly rates: readonly ExchangeRateView[];
  readonly mayChangePast: boolean;
  readonly onClose: () => void;
}

const firstRateOn = (today: string): RateForm => ({ currency: 'USD', rate: '', validFrom: today });

interface FieldsProps extends Pick<RateDialogProps, 'rates' | 'mayChangePast'> {
  readonly form: RateForm;
  readonly problems: RateProblems;
  readonly today: string;
  readonly onChange: (change: Partial<RateForm>) => void;
}

function RateFields({ form, problems, rates, today, mayChangePast, onChange }: FieldsProps): ReactNode {
  const { currency, rate, validFrom } = form;
  return (
    <>
      <CurrencyField
        value={currency}
        among={FOREIGN_CURRENCIES}
        onChange={(next) => {
          onChange({ currency: next });
        }}
      />
      <RateField
        currency={currency}
        value={rate}
        problemId={problems.rate}
        onChange={(next) => {
          onChange({ rate: next });
        }}
      />
      <DayField
        labelId="finance.counts-from"
        value={validFrom}
        min={earliestRateDay(currency, rates, { today, mayChangePast })}
        problemId={problems.validFrom}
        onChange={(day) => {
          onChange({ validFrom: day });
        }}
      />
    </>
  );
}

export function RateDialog({ scope, onClose, ...known }: RateDialogProps): ReactNode {
  const { i18n } = useLingui();
  const today = useToday();
  const { form, changeWith, submitWith, shown } = useForm(() => firstRateOn(today));
  const saving = useSave(scope, { saved: { id: 'finance.rate-saved' }, onSaved: onClose });
  const { write, problems } = readRate(form);
  const submit = submitWith(problems, () => {
    saving.save(write);
  });
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('finance.set-rate')}
      description={i18n._('finance.set-rate-body')}
      closeLabel={i18n._('finance.cancel')}
      submit={{ label: i18n._('finance.set-rate'), pending: saving.isSaving, onSubmit: submit }}
      onClose={onClose}
    >
      <div className="grid grid-cols-1 gap-4">
        <RateFields {...known} form={form} problems={shown(problems)} today={today} onChange={changeWith(saving)} />
        <Problem error={saving.error} />
      </div>
    </Modal>
  );
}
