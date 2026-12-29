import { DateField, ListToolbar, SelectField } from '@cod/plugin-merchant-shell/shell-api';
import { LEDGER_DIRECTIONS, LEDGER_TYPES, type WalletView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { SearchState } from '../hooks/use-finance-search';
import { DIRECTION_IDS, LEDGER_TYPE_IDS } from '../model/ledger-view';

const ANY = 'any';

interface LedgerFiltersProps extends SearchState {
  readonly wallets: readonly WalletView[];
}

function ChoiceFilters({ wallets, search, change }: LedgerFiltersProps): ReactNode {
  const { i18n } = useLingui();
  const any = (id: string) => ({ value: ANY, label: i18n._(id) });
  return (
    <>
      <SelectField
        label={i18n._('finance.col-wallet')}
        value={search.wallet ?? ANY}
        choices={[
          any('finance.every-wallet'),
          ...wallets.map(({ id, name }) => ({ value: id, label: name ?? i18n._('finance.default-wallet') })),
        ]}
        onChange={(value) => {
          change({ wallet: value === ANY ? undefined : value });
        }}
      />
      <SelectField
        label={i18n._('finance.col-what')}
        value={search.type ?? ANY}
        choices={[
          any('finance.every-type'),
          ...LEDGER_TYPES.map((value) => ({ value, label: i18n._(LEDGER_TYPE_IDS[value]) })),
        ]}
        onChange={(value) => {
          change({ type: LEDGER_TYPES.find((type) => type === value) });
        }}
      />
    </>
  );
}

function DirectionFilter({ search, change }: SearchState): ReactNode {
  const { i18n } = useLingui();
  return (
    <SelectField
      label={i18n._('finance.direction')}
      value={search.direction ?? ANY}
      choices={[
        { value: ANY, label: i18n._('finance.in-and-out') },
        ...LEDGER_DIRECTIONS.map((value) => ({ value, label: i18n._(DIRECTION_IDS[value]) })),
      ]}
      onChange={(value) => {
        change({ direction: LEDGER_DIRECTIONS.find((direction) => direction === value) });
      }}
    />
  );
}

export function LedgerFilters(props: LedgerFiltersProps): ReactNode {
  const { i18n } = useLingui();
  const { search, change } = props;
  return (
    <ListToolbar>
      <ChoiceFilters {...props} />
      <DirectionFilter search={search} change={change} />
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
