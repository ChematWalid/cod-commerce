import { NameText, useBusinessStores } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

interface CountsForProps {
  readonly storeId: string | null;
  readonly productId: string | null;
  readonly productName: string | null;
}

export function CountsFor({ storeId, productId, productName }: CountsForProps): ReactNode {
  const { i18n } = useLingui();
  const stores = useBusinessStores();
  if (storeId === null) return null;
  return (
    <>
      {productId !== null && (
        <>
          {' · '}
          <NameText>{productName ?? i18n._('finance.a-product')}</NameText>
        </>
      )}
      {' · '}
      <NameText>{stores.find(({ id }) => id === storeId)?.name ?? i18n._('finance.a-store')}</NameText>
    </>
  );
}
