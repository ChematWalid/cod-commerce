import { type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, PACKAGING_PRODUCTS_MAX } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { PackagedProduct } from '../model/packaging';
import { ItemName } from './atoms';
import { ProductPicker } from './product-picker';

interface PackagingProductsProps {
  readonly scope: StoreScope | null;
  readonly canPick: boolean;
  readonly products: readonly PackagedProduct[];
  readonly onChange: (products: readonly PackagedProduct[]) => void;
}

export function PackagingProducts({ scope, canPick, products, onChange }: PackagingProductsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <fieldset className="grid gap-3">
      <legend className="text-sm font-medium">{i18n._('inventory.packaging-products')}</legend>
      <p className="text-muted-foreground text-sm">{i18n._('inventory.packaging-products-hint')}</p>
      <ul className="grid gap-2 empty:hidden" aria-label={i18n._('inventory.packaging-products')}>
        {products.map(({ id, name }) => (
          <li key={id} className="flex items-center justify-between gap-3">
            <ItemName>{name}</ItemName>
            <TapButton
              variant="outline"
              aria-label={i18n._('inventory.packaging-unlink-of', { name: isolateName(name) })}
              onClick={() => {
                onChange(products.filter((product) => product.id !== id));
              }}
            >
              {i18n._('inventory.packaging-unlink')}
            </TapButton>
          </li>
        ))}
      </ul>
      {canPick && products.length < PACKAGING_PRODUCTS_MAX && (
        <ProductPicker
          scope={scope}
          takesPacks
          onPick={({ id, title }) => {
            if (!products.some((product) => product.id === id)) onChange([...products, { id, name: title }]);
          }}
        />
      )}
    </fieldset>
  );
}
