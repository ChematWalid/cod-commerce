import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button, Input } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { SEARCH_DEBOUNCE_MS } from '../constants';
import { useDebounced } from '../hooks/use-debounced';
import { useProductMatches, useProductTitle } from '../hooks/use-filter-options';

interface ProductFilterProps {
  readonly scope: StoreScope | null;
  readonly productId: string | undefined;
  readonly onChange: (productId: string | undefined) => void;
}

/** The product the filter is set to, with the way to drop it. */
function ChosenProduct({ scope, productId, onChange }: ProductFilterProps & { readonly productId: string }): ReactNode {
  const { i18n } = useLingui();
  const title = useProductTitle(scope, productId);
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <bdi>{title.data ?? productId}</bdi>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          onChange(undefined);
        }}
      >
        {i18n._('order-ops.filter-product-clear')}
      </Button>
    </div>
  );
}

/** A search box over the store's products and the matches to pick from. The filter holds the picked product's id. */
function ProductSearch({ scope, onChange }: Omit<ProductFilterProps, 'productId'>): ReactNode {
  const { i18n } = useLingui();
  const [draft, setDraft] = useState('');
  const text = useDebounced(draft.trim(), SEARCH_DEBOUNCE_MS);
  const matches = useProductMatches(scope, text);
  return (
    <div className="grid gap-2">
      <Input
        aria-label={i18n._('order-ops.filter-product')}
        type="search"
        placeholder={i18n._('order-ops.filter-product-search')}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
      />
      {text !== '' && matches.data?.length === 0 && (
        <p className="text-muted-foreground text-sm">{i18n._('order-ops.filter-product-none')}</p>
      )}
      <ul className="grid gap-1">
        {(matches.data ?? []).map((product) => (
          <li key={product.id}>
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start"
              onClick={() => {
                onChange(product.id);
              }}
            >
              <bdi>{product.title}</bdi>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The product filter: search and pick, then the picked product with a clear button. */
export function ProductFilter(props: ProductFilterProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">{i18n._('order-ops.filter-product')}</span>
      {props.productId === undefined ? (
        <ProductSearch scope={props.scope} onChange={props.onChange} />
      ) : (
        <ChosenProduct {...props} productId={props.productId} />
      )}
    </div>
  );
}
