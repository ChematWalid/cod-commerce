import { Modal, type StoreScope, SelectField } from '@cod/plugin-merchant-shell/shell-api';
import { COST_BACKDATE_DAYS_MAX, daysAfter, FINANCE_ROUTES, platformLabelOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { Problem } from '../../components/atoms';
import { AmountField, DayField, NoteField } from '../../components/money-fields';
import { DIALOG_TEST_ID } from '../../constants';
import { useSave } from '../../hooks/use-save';
import { useForm } from '../hooks/use-form';
import { usePaying } from '../hooks/use-paying';
import { useToday } from '../hooks/use-today';
import type { CostAccess } from '../model/access';
import {
  AD_PLATFORM_KEYS,
  type AdSpendForm,
  type AdSpendProblems,
  emptyAdSpendOn,
  missingRateOf,
  NO_AD,
  readAdSpend,
} from '../model/ad-spend-form';
import { AdField } from './ad-field';
import { CostForFields } from './cost-for-fields';
import { CurrencyField } from '../../components/currency-field';
import { PayingField } from './paying-field';
import { RateNeeded } from './rate-needed';
import { RateNotYours } from './rate-not-yours';

interface AdSpendDialogProps {
  readonly scope: StoreScope | null;
  readonly access: CostAccess;
  readonly onClose: () => void;
}

interface FieldsProps {
  readonly form: AdSpendForm;
  readonly problems: AdSpendProblems;
  readonly onChange: (change: Partial<AdSpendForm>) => void;
}

function WhereItRan({ form: { platform, currency }, onChange }: Omit<FieldsProps, 'problems'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-wrap gap-4">
      <SelectField
        label={i18n._('finance.ad-platform')}
        value={platform}
        choices={AD_PLATFORM_KEYS.map((value) => ({ value, label: platformLabelOf(value, i18n.locale) }))}
        onChange={(value) => {
          onChange({ platform: AD_PLATFORM_KEYS.find((key) => key === value) ?? platform });
        }}
      />
      <CurrencyField
        value={currency}
        onChange={(next) => {
          onChange({ currency: next, walletId: '' });
        }}
      />
    </div>
  );
}

function Spent({ form, problems, today, onChange }: FieldsProps & { readonly today: string }): ReactNode {
  const { currency, amount, spentOn } = form;
  return (
    <>
      <WhereItRan form={form} onChange={onChange} />
      <AmountField
        labelId="finance.amount"
        value={amount}
        currency={currency}
        problemId={problems.amount}
        onChange={(next) => {
          onChange({ amount: next });
        }}
      />
      <DayField
        labelId="finance.spent-on"
        value={spentOn}
        min={daysAfter(today, -COST_BACKDATE_DAYS_MAX)}
        max={today}
        problemId={problems.spentOn}
        onChange={(day) => {
          onChange({ spentOn: day });
        }}
      />
    </>
  );
}

function SpentFor({ scope, form, onChange }: Omit<FieldsProps, 'problems'> & Pick<AdSpendDialogProps, 'scope'>) {
  const { costFor, adId, note } = form;
  return (
    <>
      <CostForFields
        scope={scope}
        costFor={costFor}
        onChange={(next) => {
          onChange({ costFor: next, adId: NO_AD });
        }}
      />
      {costFor.product !== null && (
        <AdField
          scope={scope}
          productId={costFor.product.id}
          adId={adId}
          onChange={(next) => {
            onChange({ adId: next });
          }}
        />
      )}
      <NoteField
        note={note}
        isNeeded={false}
        onChange={(next) => {
          onChange({ note: next });
        }}
      />
    </>
  );
}

function useAdSpendForm({ scope, access, onClose }: AdSpendDialogProps) {
  const today = useToday();
  const { form, changeWith, submitWith, shown } = useForm(() => emptyAdSpendOn(today));
  const saving = useSave(scope, { saved: { id: 'finance.ad-spend-recorded' }, onSaved: onClose });
  const paying = usePaying({ scope, access, currency: form.currency, picked: form.walletId });
  const { body, problems } = readAdSpend(form, paying.walletId);
  const submit = submitWith(problems, () => {
    saving.save({ path: FINANCE_ROUTES.adSpend, body });
  });
  return { today, form, change: changeWith(saving), saving, paying, problems: shown(problems), submit };
}

export function AdSpendDialog(props: AdSpendDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { scope, access, onClose } = props;
  const { today, form, change, saving, paying, problems, submit } = useAdSpendForm(props);
  const { currency, spentOn } = form;
  const missingRate = missingRateOf(saving.error, access);
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('finance.record-ad-spend')}
      description={i18n._('finance.record-ad-spend-body')}
      closeLabel={i18n._('finance.cancel')}
      submit={{ label: i18n._('finance.record-ad-spend'), pending: saving.isSaving, onSubmit: submit }}
      onClose={onClose}
    >
      <div className="grid grid-cols-1 gap-4">
        <Spent form={form} problems={problems} today={today} onChange={change} />
        <PayingField
          paying={paying}
          problemId={problems.wallet}
          onChange={(walletId) => {
            change({ walletId });
          }}
        />
        <SpentFor scope={scope} form={form} onChange={change} />
        {missingRate?.maySet === false ? (
          <RateNotYours day={spentOn} neededKey={missingRate.neededKey} />
        ) : (
          <Problem error={saving.error} />
        )}
        {missingRate?.maySet === true && (
          <RateNeeded scope={scope} currency={currency} day={spentOn} onSet={saving.forgetError} />
        )}
      </div>
    </Modal>
  );
}
