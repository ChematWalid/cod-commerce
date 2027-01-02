import { Day, ListToolbar, Money, RowList, Section, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import {
  type AdSpendsView,
  type AdSpendView,
  FINANCE_ROUTES,
  HOME_CURRENCY,
  isolateLtr,
  type MemberNamesView,
  platformLabelOf,
  type WalletView,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { ActionButton } from '../../components/action-button';
import { DayFilters } from '../../components/day-filters';
import { Footnote } from '../../components/footnote';
import { useEntryDialog } from '../../hooks/use-entry-dialog';
import { NothingHere, PagedList } from '../../components/list-states';
import { AD_SPEND_TEST_ID } from '../../constants';
import { useWords } from '../../hooks/use-words';
import type { EntrySpec } from '../../model/entry';
import { usePages } from '../../queries';
import type { CostAccess } from '../model/access';
import { correctAdSpendOf } from '../model/cost-entries';
import { dayParamsOf, EVERY_DAY, isDaysNarrowed } from '../model/costs-search';
import { AdSpendDialog } from './ad-spend-dialog';
import { Corrections, StandingAmount } from './corrections';
import { CountsFor } from './counts-for';
import { PaidFrom, useWalletNames } from './paid-from';
import type { CostsTabProps } from './tab-props';

interface OfSpend {
  readonly spend: AdSpendView;
}

function SpentOn({ spend, members }: OfSpend & { readonly members: MemberNamesView }): ReactNode {
  const { i18n } = useLingui();
  const { platform, adId, note, actorId, currency, bookedAmount, corrections } = spend;
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        {platformLabelOf(platform, i18n.locale)}
        <CountsFor {...spend} />
      </span>
      {adId !== null && (
        <span className="text-muted-foreground text-sm [overflow-wrap:anywhere]">
          {i18n._('finance.ad-of', { ad: isolateLtr(adId) })}
        </span>
      )}
      <Footnote note={note} memberId={actorId} members={members} />
      <Corrections bookedAmount={bookedAmount} currency={currency} corrections={corrections} members={members} />
    </div>
  );
}

function SpentAmount({ spend: { amount, currency, dzd } }: OfSpend): ReactNode {
  return (
    <span className="inline-grid gap-1">
      <StandingAmount amount={amount} currency={currency} />
      {currency !== HOME_CURRENCY && amount !== 0 && (
        <span className="text-muted-foreground text-sm">
          <Money amount={dzd} />
        </span>
      )}
    </span>
  );
}

function CorrectSpend({ spend, onCorrect }: OfSpend & { readonly onCorrect: (spec: EntrySpec) => void }): ReactNode {
  const { day, list, language } = useWords();
  const name = list([platformLabelOf(spend.platform, language), day(spend.spentOn)]);
  return (
    <ActionButton
      labelId="finance.correct"
      of={name}
      onPress={() => {
        onCorrect(correctAdSpendOf(spend.currency)(spend, name));
      }}
    />
  );
}

interface AdSpendRowsProps {
  readonly rows: readonly AdSpendView[];
  readonly members: MemberNamesView;
  readonly access: CostAccess;
  readonly wallets: readonly WalletView[];
  readonly onCorrect: (spec: EntrySpec) => void;
}

function AdSpendRows({ rows, members, access, wallets, onCorrect }: AdSpendRowsProps): ReactNode {
  const correct = (spend: AdSpendView): ReactNode => <CorrectSpend spend={spend} onCorrect={onCorrect} />;
  return (
    <RowList
      labelId="finance.tab-ad-spend"
      testId={AD_SPEND_TEST_ID}
      rows={rows}
      {...(access.correctsAdSpend && { actions: correct })}
      columns={[
        { labelId: 'finance.col-ads', cell: (spend) => <SpentOn spend={spend} members={members} /> },
        { labelId: 'finance.day', cell: ({ spentOn }) => <Day at={spentOn} /> },
        { labelId: 'finance.amount', isEnd: true, cell: (spend) => <SpentAmount spend={spend} /> },
        { labelId: 'finance.paid-from', cell: ({ walletId }) => <PaidFrom walletId={walletId} wallets={wallets} /> },
      ]}
    />
  );
}

function AdSpendList({ scope, access, search, change }: CostsTabProps): ReactNode {
  const spends = usePages<AdSpendsView>(scope, FINANCE_ROUTES.adSpend, dayParamsOf(search));
  const wallets = useWalletNames(scope, access);
  const { openEntry, dialog } = useEntryDialog(scope);
  const clear = isDaysNarrowed(search)
    ? () => {
        change(EVERY_DAY);
      }
    : undefined;
  const emptyId = clear === undefined ? 'finance.ad-spend-empty' : 'finance.no-match';
  return (
    <>
      <ListToolbar>
        <DayFilters search={search} change={change} />
      </ListToolbar>
      <PagedList list={spends} empty={<NothingHere titleId={emptyId} {...(clear && { onClear: clear })} />}>
        {(rows, members) => (
          <AdSpendRows rows={rows} members={members} access={access} wallets={wallets} onCorrect={openEntry} />
        )}
      </PagedList>
      {dialog}
    </>
  );
}

export function AdSpendTab(props: CostsTabProps): ReactNode {
  const { i18n } = useLingui();
  const { scope, access } = props;
  const [isAdding, setIsAdding] = useState(false);
  const record = access.recordsAdSpend && (
    <TapButton
      onClick={() => {
        setIsAdding(true);
      }}
    >
      {i18n._('finance.record-ad-spend')}
    </TapButton>
  );
  return (
    <Section titleId="finance.tab-ad-spend" actions={record}>
      {access.seesAdSpend && <AdSpendList {...props} />}
      {isAdding && (
        <AdSpendDialog
          scope={scope}
          access={access}
          onClose={() => {
            setIsAdding(false);
          }}
        />
      )}
    </Section>
  );
}
