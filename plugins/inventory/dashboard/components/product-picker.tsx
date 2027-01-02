import {
  type PickedProduct,
  ProductPicker as ShellProductPicker,
  type StoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { inventoryRequest } from '../api';
import { INVENTORY_QUERY_KEY } from '../constants';
import { errorWordsOf, isForbidden } from '../model/errors';

interface ProductPickerProps {
  readonly scope: StoreScope | null;
  readonly takesPacks: boolean;
  readonly onPick: (product: PickedProduct) => void;
}

const TEXTS = {
  ...{ searchId: 'inventory.search-product', listId: 'inventory.products', noneId: 'inventory.no-product' },
  ...{ loadingId: 'inventory.loading', retryId: 'inventory.retry' },
} as const;

export function ProductPicker({ takesPacks, ...props }: ProductPickerProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ShellProductPicker
      {...props}
      queryKey={INVENTORY_QUERY_KEY}
      request={inventoryRequest}
      texts={TEXTS}
      errorIdOf={(error) => errorWordsOf(error, i18n.locale).id}
      mayRetry={(error) => !isForbidden(error)}
      refusalIdOf={({ type }) => (type === 'pack' && !takesPacks ? 'inventory.code-pack-not-counted' : undefined)}
    />
  );
}
