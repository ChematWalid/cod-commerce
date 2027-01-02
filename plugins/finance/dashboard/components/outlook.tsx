import {
  type StoreScope,
  NameText,
  TabBar,
  Day,
  Money,
  SignedMoney,
  Section,
} from '@cod/plugin-merchant-shell/shell-api';
import { categoryLabelOf, COSTS_LINK, costsWithoutWalletLink, OUTLOOK_WINDOWS, type OutlookView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { OUTLOOK_TEST_ID } from '../constants';
import type { SearchState } from '../hooks/use-finance-search';
import { useWords } from '../hooks/use-words';
import { useOutlook } from '../queries';
import { WALLET_BALANCE } from './atoms';
import { Loaded } from './list-states';

const WINDOWS = OUTLOOK_WINDOWS.map(String);
const [FIRST_WINDOW = ''] = WINDOWS;

interface CostsLinkProps {
  readonly link?: typeof COSTS_LINK | ReturnType<typeof costsWithoutWalletLink>;
  readonly textId?: string;
}

export function CostsLink({ link = COSTS_LINK, textId = 'finance.go-to-costs' }: CostsLinkProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Link {...link} className="-my-2 inline-flex min-h-11 items-center underline underline-offset-2">
      {i18n._(textId)}
    </Link>
  );
}

function DueList({ due }: Pick<OutlookView, 'due'>): ReactNode {
  const { i18n } = useLingui();
  if (due.length === 0) {
    return (
      <p className="text-sm">
        {i18n._('finance.outlook-empty')} <CostsLink />
      </p>
    );
  }
  return (
    <ul className="grid gap-2">
      {due.map(({ name, category, dueOn, amount }, at) => (
        <li key={`${dueOn}-${String(at)}`} className="flex flex-wrap justify-between gap-x-3 text-sm">
          <span>
            <NameText>{name ?? categoryLabelOf(category, i18n.locale)}</NameText> · <Day at={dueOn} />
          </span>
          <Money amount={amount} />
        </li>
      ))}
    </ul>
  );
}

interface ForecastProps {
  readonly outlook: OutlookView;
  readonly days: string;
}

function NotCounted({ outlook: { dueWithoutWallet }, days }: ForecastProps): ReactNode {
  const { i18n } = useLingui();
  const { money } = useWords();
  if (dueWithoutWallet === '0') return null;
  return (
    <p className="text-sm">
      {i18n._('finance.outlook-without-wallet', { amount: money(dueWithoutWallet) })}{' '}
      <CostsLink link={costsWithoutWalletLink(days)} textId="finance.see-these-costs" />
    </p>
  );
}

function Forecast({ outlook, days }: ForecastProps): ReactNode {
  const { i18n } = useLingui();
  const lines = [
    ['finance.outlook-now', outlook.cashNow],
    ['finance.outlook-due', outlook.dueTotal],
    ['finance.outlook-after', outlook.cashAfter],
  ] as const;
  return (
    <div data-testid={OUTLOOK_TEST_ID} className="bg-card grid gap-4 rounded-lg border p-4">
      <dl className="grid grid-cols-1 gap-3 @xl:grid-cols-3">
        {lines.map(([id, amount]) => (
          <div key={id} className="grid gap-1">
            <dt className="text-muted-foreground text-sm">{i18n._(id)}</dt>
            <dd className="font-semibold">
              <SignedMoney amount={amount} words={WALLET_BALANCE} />
            </dd>
          </div>
        ))}
      </dl>
      <DueList due={outlook.due} />
      <NotCounted outlook={outlook} days={days} />
    </div>
  );
}

export function Outlook({ scope, search, change }: SearchState & { readonly scope: StoreScope | null }): ReactNode {
  const { i18n } = useLingui();
  const days = search.days ?? FIRST_WINDOW;
  const outlook = useOutlook(scope, days);
  const windows = (
    <TabBar
      label={i18n._('finance.outlook-window')}
      tabs={WINDOWS.map((value) => ({ value, label: i18n._('finance.outlook-days', { days: Number(value) }) }))}
      shown={days}
      onShow={(next) => {
        change({ days: next });
      }}
    />
  );
  return (
    <Section titleId="finance.outlook" actions={windows}>
      <Loaded answer={outlook}>{(data) => <Forecast outlook={data} days={days} />}</Loaded>
    </Section>
  );
}
