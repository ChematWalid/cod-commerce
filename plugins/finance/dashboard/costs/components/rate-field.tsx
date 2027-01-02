import type { WalletCurrency } from '@cod/shared';
import { TextField } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { CURRENCY_IDS } from '../../components/money-fields';

interface RateFieldProps {
  readonly currency: WalletCurrency;
  readonly value: string;
  readonly problemId?: string | undefined;
  readonly onChange: (rate: string) => void;
}

export function RateField({ currency, value, problemId, onChange }: RateFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <TextField
      label={i18n._('finance.rate-for-one', { currency: i18n._(CURRENCY_IDS[currency]) })}
      suffix={i18n._('finance.currency-dzd')}
      errorId={problemId}
      inputMode="decimal"
      autoComplete="off"
      dir="ltr"
      className="min-h-11"
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}
