import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Input, Label } from '@vendure/dashboard';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { SEARCH_DEBOUNCE_MS } from '../constants';
import { useProductMatches, useProductTitle } from '../queries';
import { TapButton } from './atoms';

interface ProductFilterProps {
  readonly scope: StoreScope | null;
  readonly productId: string | undefined;
  readonly onChange: (productId: string | undefined) => void;
}

/** The product the list is narrowed to, with the way to drop it. */
function ChosenProduct({ scope, productId, onChange }: ProductFilterProps & { readonly productId: string }): ReactNode {
  const { i18n } = useLingui();
  const title = useProductTitle(scope, productId);
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-2 text-sm">
      <span>{i18n._('returns.filter-product')}</span>
      <bdi className="font-medium [overflow-wrap:anywhere]">{title.data ?? productId}</bdi>
      <TapButton
        variant="ghost"
        onClick={() => {
          onChange(undefined);
        }}
      >
        {i18n._('returns.filter-product-clear')}
      </TapButton>
    </div>
  );
}

function useHeld(value: string): string {
  const [held, setHeld] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setHeld(value);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [value]);
  return held;
}

/** A search over the store's products and the matches to pick from. */
function ProductSearch({ scope, onChange }: Omit<ProductFilterProps, 'productId'>): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const [draft, setDraft] = useState('');
  const text = useHeld(draft.trim());
  const matches = useProductMatches(scope, text);
  return (
    <div className="grid w-full gap-1 sm:w-64">
      <Label htmlFor={id}>{i18n._('returns.filter-product')}</Label>
      <Input
        id={id}
        type="search"
        className="min-h-11"
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
      />
      <p role="status" className="text-muted-foreground text-sm empty:hidden">
        {text !== '' && matches.data?.length === 0 ? i18n._('returns.filter-product-none') : ''}
        {matches.isError ? i18n._('returns.filter-product-failed') : ''}
      </p>
      <ul className="grid gap-1">
        {(text === '' ? [] : (matches.data ?? [])).map((product) => (
          <li key={product.id}>
            <TapButton
              variant="outline"
              className="h-auto w-full justify-start whitespace-normal text-start"
              onClick={() => {
                onChange(product.id);
              }}
            >
              <bdi>{product.title}</bdi>
            </TapButton>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProductFilter(props: ProductFilterProps): ReactNode {
  return props.productId === undefined ? (
    <ProductSearch scope={props.scope} onChange={props.onChange} />
  ) : (
    <ChosenProduct {...props} productId={props.productId} />
  );
}
