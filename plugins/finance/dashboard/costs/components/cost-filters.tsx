import { ListToolbar, SelectField, type UrlState } from '@cod/plugin-merchant-shell/shell-api';
import { OUTLOOK_WINDOWS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { type CostsSearch, WITHOUT_WALLET } from '../model/costs-search';

const EVERY_COST = 'every';
const WINDOWS = OUTLOOK_WINDOWS.map(String);

export function CostFilters({ search: { wallet, due }, change }: UrlState<CostsSearch>): ReactNode {
  const { i18n } = useLingui();
  return (
    <ListToolbar>
      <SelectField
        label={i18n._('finance.paid-from')}
        value={wallet ?? EVERY_COST}
        choices={[
          { value: EVERY_COST, label: i18n._('finance.with-or-without-wallet') },
          { value: WITHOUT_WALLET, label: i18n._('finance.without-wallet') },
        ]}
        onChange={(next) => {
          change({ wallet: next === WITHOUT_WALLET ? WITHOUT_WALLET : undefined });
        }}
      />
      <SelectField
        label={i18n._('finance.due-within')}
        value={due ?? EVERY_COST}
        choices={[
          { value: EVERY_COST, label: i18n._('finance.any-time') },
          ...WINDOWS.map((days) => ({ value: days, label: i18n._('finance.outlook-days', { days: Number(days) }) })),
        ]}
        onChange={(next) => {
          change({ due: WINDOWS.find((days) => days === next) });
        }}
      />
    </ListToolbar>
  );
}
