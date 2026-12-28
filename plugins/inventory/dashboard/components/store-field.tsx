import { SelectField } from '@cod/plugin-merchant-shell/shell-api';
import { STOCK_STORES_MAX } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { StockStores } from '../hooks/use-stock-stores';
import { ALL_STORES, type StoresChoice } from '../model/url-state';

const THIS_STORE = 'this';

interface StoreFieldProps {
  readonly stores: StockStores;
  readonly onChange: (choice: StoresChoice | undefined) => void;
}

export function StoreField({ stores: { stores, choice }, onChange }: StoreFieldProps): ReactNode {
  const { i18n } = useLingui();
  if (stores.length > STOCK_STORES_MAX || (stores.length < 2 && choice === undefined)) return null;
  return (
    <SelectField
      label={i18n._('inventory.stores')}
      value={choice ?? THIS_STORE}
      choices={[
        { value: THIS_STORE, label: i18n._('inventory.stores-this') },
        { value: ALL_STORES, label: i18n._('inventory.stores-all') },
      ]}
      onChange={(value) => {
        onChange(value === ALL_STORES ? ALL_STORES : undefined);
      }}
    />
  );
}
