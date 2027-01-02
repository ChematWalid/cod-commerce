import { SelectField } from '@cod/plugin-merchant-shell/shell-api';
import { WALLET_CURRENCY_DECIMALS, type WalletCurrency } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { CURRENCY_IDS } from './money-fields';

const EVERY_CURRENCY = Object.keys(WALLET_CURRENCY_DECIMALS) as readonly WalletCurrency[];

interface CurrencyFieldProps {
  readonly value: WalletCurrency;
  readonly among?: readonly WalletCurrency[];
  readonly onChange: (currency: WalletCurrency) => void;
}

export function CurrencyField({ value, among = EVERY_CURRENCY, onChange }: CurrencyFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <SelectField
      label={i18n._('finance.currency')}
      value={value}
      choices={among.map((currency) => ({ value: currency, label: i18n._(CURRENCY_IDS[currency]) }))}
      onChange={(next) => {
        onChange(among.find((currency) => currency === next) ?? value);
      }}
    />
  );
}
