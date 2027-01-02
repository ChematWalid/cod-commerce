import { Day, Money, NameText, RowList, RowMenu } from '@cod/plugin-merchant-shell/shell-api';
import {
  categoryLabelOf,
  type ExpensesView,
  type ExpenseView,
  FINANCE_ROUTES,
  isPerOrder,
  type WalletView,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { useEntryDialog } from '../../hooks/use-entry-dialog';
import { NothingHere, PagedList } from '../../components/list-states';
import { COST_TEST_ID } from '../../constants';
import type { EntrySpec } from '../../model/entry';
import { usePages } from '../../queries';
import { useToday } from '../hooks/use-today';
import type { CostAccess } from '../model/access';
import { COST_ACTION_IDS, costActionsOf, costSpecOf } from '../model/cost-entries';
import { SCHEDULE_IDS } from '../model/cost-form';
import { areCostsNarrowed, costParamsOf, EVERY_COST, historyOf } from '../model/costs-search';
import { CostFilters } from './cost-filters';
import { CountsFor } from './counts-for';
import { PaidFrom, useWalletNames } from './paid-from';
import type { CostsTabProps } from './tab-props';

interface OfCost {
  readonly cost: ExpenseView;
}

function EveryAmount({ cost: { amounts } }: OfCost): ReactNode {
  const { i18n } = useLingui();
  if (amounts.length < 2) return null;
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center text-sm underline underline-offset-2">
        {i18n._('finance.every-amount')}
      </summary>
      <ul className="grid gap-1 text-sm">
        {amounts.map(({ amount, validFrom }, at) => (
          <li key={`${validFrom}-${String(at)}`}>
            <Money amount={amount} /> · {i18n._('finance.from')} <Day at={validFrom} />
          </li>
        ))}
      </ul>
    </details>
  );
}

function CostName({ cost }: OfCost): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <NameText>{cost.name}</NameText>
      </span>
      <span className="text-muted-foreground text-sm">
        {categoryLabelOf(cost.category, i18n.locale)}
        <CountsFor {...cost} />
      </span>
      <EveryAmount cost={cost} />
    </div>
  );
}

function NextPayment({ cost: { schedule, startsOn, nextDueOn, endsOn, isEnded } }: OfCost): ReactNode {
  const { i18n } = useLingui();
  const end = endsOn !== null && (
    <span className="text-sm">
      {i18n._('finance.until')} <Day at={endsOn} />
    </span>
  );
  if (isEnded) return <span>{i18n._('finance.cost-ended')}</span>;
  return (
    <div className="grid justify-items-start gap-1">
      {isPerOrder(schedule) && (
        <span>
          {i18n._('finance.counts-from')} <Day at={startsOn} />
        </span>
      )}
      {nextDueOn !== null && <Day at={nextDueOn} />}
      {end}
    </div>
  );
}

function CostPaidFrom({ cost, wallets }: OfCost & { readonly wallets: readonly WalletView[] }): ReactNode {
  const { i18n } = useLingui();
  if (isPerOrder(cost.schedule)) return i18n._('finance.no-wallet-moves');
  return <PaidFrom walletId={cost.walletId} wallets={wallets} />;
}

interface CostMenuProps extends OfCost {
  readonly access: CostAccess;
  readonly onOpen: (spec: EntrySpec) => void;
  readonly onHistory: (costId: string) => void;
}

function CostMenu({ cost, access, onOpen, onHistory }: CostMenuProps): ReactNode {
  const today = useToday();
  return (
    <RowMenu
      labelId="finance.more-of"
      name={cost.name}
      actions={costActionsOf(cost, access, today)}
      labelIds={COST_ACTION_IDS}
      onChoose={(action) => {
        if (action === 'history') onHistory(cost.id);
        else onOpen(costSpecOf(action, cost, { today, mayChangePast: access.correctsCosts }));
      }}
    />
  );
}

function NoCosts({ search, change }: Pick<CostsTabProps, 'search' | 'change'>): ReactNode {
  if (!areCostsNarrowed(search)) return <NothingHere titleId="finance.costs-empty" />;
  return (
    <NothingHere
      titleId="finance.no-match"
      onClear={() => {
        change(EVERY_COST);
      }}
    />
  );
}

export function CostList({ scope, access, search, change }: CostsTabProps): ReactNode {
  const { i18n } = useLingui();
  const costs = usePages<ExpensesView>(scope, FINANCE_ROUTES.expenses, costParamsOf(search));
  const wallets = useWalletNames(scope, access);
  const { openEntry, dialog } = useEntryDialog(scope);
  const showHistory = (costId: string): void => {
    change(historyOf(search, costId));
  };
  const menu = (cost: ExpenseView): ReactNode => (
    <CostMenu cost={cost} access={access} onOpen={openEntry} onHistory={showHistory} />
  );
  return (
    <>
      <CostFilters search={search} change={change} />
      <PagedList list={costs} empty={<NoCosts search={search} change={change} />}>
        {(rows) => (
          <RowList
            labelId="finance.tab-costs"
            testId={COST_TEST_ID}
            rows={rows}
            actions={menu}
            columns={[
              { labelId: 'finance.col-cost', cell: (cost) => <CostName cost={cost} /> },
              { labelId: 'finance.how-often', cell: ({ schedule }) => i18n._(SCHEDULE_IDS[schedule]) },
              { labelId: 'finance.amount', isEnd: true, cell: ({ amount }) => <Money amount={amount} /> },
              { labelId: 'finance.next-payment', cell: (cost) => <NextPayment cost={cost} /> },
              { labelId: 'finance.paid-from', cell: (cost) => <CostPaidFrom cost={cost} wallets={wallets} /> },
            ]}
          />
        )}
      </PagedList>
      {dialog}
    </>
  );
}
