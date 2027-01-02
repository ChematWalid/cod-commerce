import { Modal, Quiet, type StoreScope, SelectField, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { EXPENSE_NAME_MAX, FINANCE_ROUTES, HOME_CURRENCY, isPerOrder, type Schedule, SCHEDULES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { Problem } from '../../components/atoms';
import { AmountField, CategoryField, DayField } from '../../components/money-fields';
import { DIALOG_TEST_ID } from '../../constants';
import { useSave } from '../../hooks/use-save';
import { useForm } from '../hooks/use-form';
import { usePaying } from '../hooks/use-paying';
import { useToday } from '../hooks/use-today';
import type { CostAccess } from '../model/access';
import {
  type CostForm,
  type CostProblems,
  earliestStartOf,
  emptyCostOn,
  paymentsBookedNow,
  readCost,
  SCHEDULE_IDS,
  START_LABEL_IDS,
} from '../model/cost-form';
import { CostForFields } from './cost-for-fields';
import { PayingField } from './paying-field';

const PACKAGING = 'packaging';

interface FieldsProps {
  readonly form: CostForm;
  readonly problems: CostProblems;
  readonly onChange: (change: Partial<CostForm>) => void;
}

function WhatFor({ form, problems, onChange }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <CategoryField
        value={form.category}
        problemId={problems.category}
        onChange={(category) => {
          onChange({ category });
        }}
      />
      {form.category === PACKAGING && <Quiet id="finance.packaging-note" />}
      <TextField
        label={i18n._('finance.cost-name')}
        hint={i18n._('finance.cost-name-hint')}
        errorId={problems.name}
        maxLength={EXPENSE_NAME_MAX}
        autoComplete="off"
        className="min-h-11"
        value={form.name}
        onChange={(event) => {
          onChange({ name: event.target.value });
        }}
      />
    </>
  );
}

function BookedNow({ form, today }: { readonly form: CostForm; readonly today: string }): ReactNode {
  const { i18n } = useLingui();
  const count = paymentsBookedNow(form, today);
  const text = count === 0 ? '' : i18n._('finance.payments-booked-now', { count });
  return (
    <p role="status" className="text-sm empty:hidden">
      {isPerOrder(form.schedule) ? i18n._('finance.per-order-note') : text}
    </p>
  );
}

function HowOften(props: FieldsProps & { readonly today: string; readonly mayChangePast: boolean }): ReactNode {
  const { form, problems, today, mayChangePast, onChange } = props;
  const { i18n } = useLingui();
  const { schedule, startsOn } = form;
  return (
    <>
      <div className="flex flex-wrap gap-4">
        <SelectField
          label={i18n._('finance.how-often')}
          value={schedule}
          choices={SCHEDULES.map((value) => ({ value, label: i18n._(SCHEDULE_IDS[value]) }))}
          onChange={(value) => {
            onChange({ schedule: SCHEDULES.find((known: Schedule) => known === value) ?? schedule });
          }}
        />
        <DayField
          labelId={START_LABEL_IDS[schedule]}
          value={startsOn}
          min={earliestStartOf(schedule, today, mayChangePast)}
          problemId={problems.startsOn}
          onChange={(day) => {
            onChange({ startsOn: day });
          }}
        />
      </div>
      <BookedNow form={form} today={today} />
    </>
  );
}

interface CostDialogProps {
  readonly scope: StoreScope | null;
  readonly access: CostAccess;
  readonly onClose: () => void;
}

function useCostForm({ scope, access, onClose }: CostDialogProps) {
  const today = useToday();
  const { form, changeWith, submitWith, shown } = useForm(() => emptyCostOn(today));
  const saving = useSave(scope, { saved: { id: 'finance.cost-added' }, onSaved: onClose });
  const paying = usePaying({ scope, access, currency: HOME_CURRENCY, picked: form.walletId });
  const { body, problems } = readCost(form, paying.walletId);
  const submit = submitWith(problems, () => {
    saving.save({ path: FINANCE_ROUTES.expenses, body });
  });
  return { today, form, change: changeWith(saving), saving, paying, problems: shown(problems), submit };
}

interface PaidAndForProps extends Pick<CostDialogProps, 'scope'> {
  readonly state: ReturnType<typeof useCostForm>;
}

function PaidAndFor({ state, scope }: PaidAndForProps): ReactNode {
  const { form, change, paying, problems } = state;
  return (
    <>
      {!isPerOrder(form.schedule) && (
        <PayingField
          paying={paying}
          problemId={problems.wallet}
          onChange={(walletId) => {
            change({ walletId });
          }}
        />
      )}
      <CostForFields
        scope={scope}
        costFor={form.costFor}
        onChange={(costFor) => {
          change({ costFor });
        }}
      />
    </>
  );
}

export function CostDialog(props: CostDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { access, onClose } = props;
  const state = useCostForm(props);
  const { today, form, change, saving, problems, submit } = state;
  const fields = { form, problems, onChange: change };
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('finance.add-cost')}
      description={i18n._('finance.add-cost-body')}
      closeLabel={i18n._('finance.cancel')}
      submit={{ label: i18n._('finance.add-cost'), pending: saving.isSaving, onSubmit: submit }}
      onClose={onClose}
    >
      <div className="grid grid-cols-1 gap-4">
        <WhatFor {...fields} />
        <AmountField
          labelId="finance.amount"
          value={form.amount}
          currency={HOME_CURRENCY}
          problemId={problems.amount}
          onChange={(amount) => {
            change({ amount });
          }}
        />
        <HowOften {...fields} today={today} mayChangePast={access.correctsCosts} />
        <PaidAndFor scope={props.scope} state={state} />
        <Problem error={saving.error} />
      </div>
    </Modal>
  );
}
