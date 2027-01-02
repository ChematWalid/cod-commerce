import { ChoiceField, DateField, ListToolbar } from '@cod/plugin-merchant-shell/shell-api';
import { LEDGER_DIRECTIONS, LEDGER_TYPES, type WalletView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { SearchState } from '../hooks/use-finance-search';
import { DIRECTION_IDS, LEDGER_TYPE_IDS } from '../model/ledger-view';

interface LedgerFiltersProps extends SearchState {
  readonly wallets: readonly WalletView[];
}

function ChoiceFilters({ wallets, search, change }: LedgerFiltersProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <ChoiceField
        label={i18n._('finance.col-wallet')}
        anyLabel={i18n._('finance.every-wallet')}
        value={search.wallet}
        choices={wallets.map(({ id, name }) => ({ value: id, label: name ?? i18n._('finance.default-wallet') }))}
        onChange={(wallet) => {
          change({ wallet });
        }}
      />
      <ChoiceField
        label={i18n._('finance.col-what')}
        anyLabel={i18n._('finance.every-type')}
        value={search.type}
        choices={LEDGER_TYPES.map((value) => ({ value, label: i18n._(LEDGER_TYPE_IDS[value]) }))}
        onChange={(type) => {
          change({ type });
        }}
      />
      <ChoiceField
        label={i18n._('finance.direction')}
        anyLabel={i18n._('finance.in-and-out')}
        value={search.direction}
        choices={LEDGER_DIRECTIONS.map((value) => ({ value, label: i18n._(DIRECTION_IDS[value]) }))}
        onChange={(direction) => {
          change({ direction });
        }}
      />
    </>
  );
}

export function LedgerFilters(props: LedgerFiltersProps): ReactNode {
  const { i18n } = useLingui();
  const { search, change } = props;
  return (
    <ListToolbar>
      <ChoiceFilters {...props} />
      <DateField
        label={i18n._('finance.from')}
        value={search.from}
        max={search.to}
        onChange={(from) => {
          change({ from });
        }}
      />
      <DateField
        label={i18n._('finance.to')}
        value={search.to}
        min={search.from}
        onChange={(to) => {
          change({ to });
        }}
      />
    </ListToolbar>
  );
}
