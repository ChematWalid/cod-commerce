import { NameText, useBusinessStores } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

interface CountsForProps {
  readonly storeId: string | null;
  readonly productId: string | null;
}

export function CountsFor({ storeId, productId }: CountsForProps): ReactNode {
  const { i18n } = useLingui();
  const stores = useBusinessStores();
  if (storeId === null) return null;
  const name = stores.find(({ id }) => id === storeId)?.name ?? i18n._('finance.a-store');
  const text = productId === null ? name : i18n._('finance.for-product-of', { name: isolateName(name) });
  return (
    <>
      {' · '}
      <NameText>{text}</NameText>
    </>
  );
}
