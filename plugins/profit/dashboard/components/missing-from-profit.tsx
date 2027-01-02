import { Section, type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { ADD_COST_LINK, type ProfitHealthItem, type ProfitHealthKey, TO_GIVE_BACK_LINK } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { PROFIT_HEALTH_TEST_ID } from '../constants';
import { useNoFixedCosts } from '../hooks/use-no-fixed-costs';
import type { ReportAccess } from '../model/access';
import { AddBuyPrices } from './add-buy-prices';
import { GoTo } from './go-to';

interface MissingProps {
  readonly scope: StoreScope | null;
  readonly access: ReportAccess;
  readonly items: readonly ProfitHealthItem[];
}

const ITEM_IDS: Readonly<Record<ProfitHealthKey, string>> = {
  'buy-prices': 'profit.missing-buy-prices',
  'fixed-costs': 'profit.missing-fixed-costs',
  'missing-units': 'profit.missing-units',
  'refunds-owed': 'profit.missing-refunds',
};

const MISSING_UNITS_LINK = { to: '/inventory/missing', search: { stores: 'all' } } as const;

function FixedCostsAnswers({ scope }: Pick<MissingProps, 'scope'>): ReactNode {
  const { i18n } = useLingui();
  const { tell, isSaving } = useNoFixedCosts(scope);
  return (
    <>
      <GoTo labelId="profit.add-cost" place={ADD_COST_LINK} />
      <TapButton variant="outline" disabled={isSaving} aria-busy={isSaving} onClick={tell}>
        {i18n._('profit.i-have-none')}
      </TapButton>
    </>
  );
}

function Answers({ itemKey, scope, access }: Omit<MissingProps, 'items'> & { readonly itemKey: ProfitHealthKey }) {
  const answers: Readonly<Record<ProfitHealthKey, ReactNode>> = {
    'buy-prices': access.addsBuyPrices && <AddBuyPrices />,
    'fixed-costs': access.addsCosts && <FixedCostsAnswers scope={scope} />,
    'missing-units': access.opensMissingUnits && <GoTo labelId="profit.see-missing-units" place={MISSING_UNITS_LINK} />,
    'refunds-owed': access.opensRefunds && <GoTo labelId="profit.see-refunds" place={TO_GIVE_BACK_LINK} />,
  };
  return <div className="flex flex-wrap gap-2 empty:hidden">{answers[itemKey]}</div>;
}

function Item({ item, ...props }: Omit<MissingProps, 'items'> & { readonly item: ProfitHealthItem }): ReactNode {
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

export function MissingFromProfit({ items, ...props }: MissingProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Section titleId="profit.missing">
      <ul aria-label={i18n._('profit.missing')} className="grid grid-cols-1 gap-2">
        {items.map((item) => (
          <Item key={item.key} item={item} {...props} />
        ))}
      </ul>
    </Section>
  );
}
