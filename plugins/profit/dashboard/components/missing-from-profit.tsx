import { Section, type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { ADD_COST_LINK, type ProfitHealthItem, type ProfitHealthKey, TO_GIVE_BACK_LINK } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import type { ReactElement, ReactNode } from 'react';
import { PROFIT_HEALTH_TEST_ID } from '../constants';
import { useNoFixedCosts } from '../hooks/use-no-fixed-costs';
import type { ReportAccess } from '../model/access';
import type { ReportParams } from '../model/report-search';
import { useProfitHealth } from '../queries';
import { Loaded } from './list-states';

interface MissingProps {
  readonly scope: StoreScope | null;
  readonly access: ReportAccess;
  readonly params: ReportParams;
}

const ITEM_IDS: Readonly<Record<ProfitHealthKey, string>> = {
  'buy-prices': 'profit.missing-buy-prices',
  'fixed-costs': 'profit.missing-fixed-costs',
  'missing-units': 'profit.missing-units',
  'refunds-owed': 'profit.missing-refunds',
};

const BUY_PRICES_LINK = { to: '/inventory', search: { stores: 'all' } } as const;
const MISSING_UNITS_LINK = { to: '/inventory/missing', search: { stores: 'all' } } as const;

interface GoToProps {
  readonly labelId: string;
  readonly link: ReactElement;
}

function GoTo({ labelId, link }: GoToProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <TapButton variant="outline" nativeButton={false} render={link}>
      {i18n._(labelId)}
    </TapButton>
  );
}

function FixedCostsAnswers({ scope }: Pick<MissingProps, 'scope'>): ReactNode {
  const { i18n } = useLingui();
  const { tell, isSaving } = useNoFixedCosts(scope);
  return (
    <>
      <GoTo labelId="profit.add-cost" link={<Link {...ADD_COST_LINK} />} />
      <TapButton variant="outline" disabled={isSaving} aria-busy={isSaving} onClick={tell}>
        {i18n._('profit.i-have-none')}
      </TapButton>
    </>
  );
}

function Answers({ itemKey, scope, access }: Omit<MissingProps, 'params'> & { readonly itemKey: ProfitHealthKey }) {
  const answers: Readonly<Record<ProfitHealthKey, ReactNode>> = {
    'buy-prices': access.addsBuyPrices && <GoTo labelId="profit.add-buy-prices" link={<Link {...BUY_PRICES_LINK} />} />,
    'fixed-costs': access.addsCosts && <FixedCostsAnswers scope={scope} />,
    'missing-units': access.opensMissingUnits && (
      <GoTo labelId="profit.see-missing-units" link={<Link {...MISSING_UNITS_LINK} />} />
    ),
    'refunds-owed': access.opensRefunds && <GoTo labelId="profit.see-refunds" link={<Link {...TO_GIVE_BACK_LINK} />} />,
  };
  return <div className="flex flex-wrap gap-2 empty:hidden">{answers[itemKey]}</div>;
}

function Item({ item, ...props }: Omit<MissingProps, 'params'> & { readonly item: ProfitHealthItem }): ReactNode {
  const { i18n } = useLingui();
  return (
    <li
      data-testid={PROFIT_HEALTH_TEST_ID}
      className="bg-card grid grid-cols-1 items-center gap-3 rounded-lg border p-3 @2xl:grid-cols-[minmax(0,1fr)_auto]"
    >
      <p className="text-sm">{i18n._(ITEM_IDS[item.key], { count: item.count })}</p>
      <Answers {...props} itemKey={item.key} />
    </li>
  );
}

export function MissingFromProfit({ params, ...props }: MissingProps): ReactNode {
  const { i18n } = useLingui();
  const health = useProfitHealth(props.scope, params);
  return (
    <Section titleId="profit.missing">
      <Loaded answer={health}>
        {({ items }) => (
          <ul aria-label={i18n._('profit.missing')} className="grid grid-cols-1 gap-2">
            {items.map((item) => (
              <Item key={item.key} item={item} {...props} />
            ))}
          </ul>
        )}
      </Loaded>
    </Section>
  );
}
