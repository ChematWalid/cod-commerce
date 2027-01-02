import { Day, NameText, type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { FINANCE_ROUTES, type MemberNamesView, type SalariesView, type SalaryPaymentRowView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { ActionButton } from '../../components/action-button';
import { NothingHere, PagedList } from '../../components/list-states';
import { SALARY_PAYMENT_TEST_ID } from '../../constants';
import { useWords } from '../../hooks/use-words';
import type { EntrySpec } from '../../model/entry';
import { usePages } from '../../queries';
import type { CostAccess } from '../model/access';
import { dayInMonth } from '../model/booked-view';
import { correctSalaryOf } from '../model/cost-entries';
import { Corrections, StandingAmount } from './corrections';

export function MonthName({ month }: { readonly month: string }): ReactNode {
  const { formatDate } = useLocalFormat();
  return <time dateTime={month}>{formatDate(dayInMonth(month), { month: 'long', year: 'numeric' })}</time>;
}

interface SalariesProps {
  readonly scope: StoreScope | null;
  readonly access: CostAccess;
  readonly month: string;
  readonly onCorrect: (spec: EntrySpec) => void;
}

interface PaymentProps extends Pick<SalariesProps, 'access' | 'onCorrect'> {
  readonly payment: SalaryPaymentRowView;
  readonly members: MemberNamesView;
}

function Payment({ payment, members, access, onCorrect }: PaymentProps): ReactNode {
  const { i18n } = useLingui();
  const { day, list } = useWords();
  const name = payment.name ?? i18n._('finance.unknown-member');
  const label = list([name, day(payment.paidOn)]);
  return (
    <li data-testid={SALARY_PAYMENT_TEST_ID} className="grid justify-items-start gap-1">
      <span>
        <NameText>{name}</NameText> · <Day at={payment.paidOn} /> · <StandingAmount amount={payment.amount} />
      </span>
      <Corrections bookedAmount={payment.bookedAmount} corrections={payment.corrections} members={members} />
      {access.correctsSalaries && (
        <ActionButton
          labelId="finance.correct"
          of={label}
          onPress={() => {
            onCorrect(correctSalaryOf(payment, label));
          }}
        />
      )}
    </li>
  );
}

function PaymentsOfMonth({ scope, month, ...props }: SalariesProps): ReactNode {
  const { i18n } = useLingui();
  const salaries = usePages<SalariesView>(scope, FINANCE_ROUTES.salaries, { month });
  return (
    <PagedList list={salaries} empty={<NothingHere titleId="finance.salaries-empty" />}>
      {(rows, members) => (
        <ul aria-label={i18n._('finance.salary-payments')} className="grid gap-3 text-sm">
          {rows.map((payment) => (
            <Payment key={payment.id} payment={payment} members={members} {...props} />
          ))}
        </ul>
      )}
    </PagedList>
  );
}

export function SalaryPayments(props: SalariesProps): ReactNode {
  const { i18n } = useLingui();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="grid justify-items-start gap-2">
      <span className="font-medium">{i18n._('finance.salaries')}</span>
      {props.access.seesSalaries && (
        <TapButton
          variant="outline"
          aria-expanded={isOpen}
          onClick={() => {
            setIsOpen(!isOpen);
          }}
        >
          {i18n._(isOpen ? 'finance.hide-payments' : 'finance.see-payments')}
        </TapButton>
      )}
      {isOpen && <PaymentsOfMonth {...props} />}
    </div>
  );
}
