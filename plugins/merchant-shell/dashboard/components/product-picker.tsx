import { PRODUCT_SEARCH_MAX, type ProductType } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useQuery } from '@tanstack/react-query';
import { Input, Label } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { PRODUCT_MATCHES_LIMIT, PRODUCT_SEARCH_DELAY_MS } from '../constants';
import { useSettled } from '../hooks/use-settled';
import type { ApiRequestOptions } from '../model/api-request';
import { type StoreScope, storeQuery } from '../store-bound/store-query';
import { NameText } from './inline-texts';
import { LoadError, LoadingRows } from './list-states';
import { TapButton } from './tap-button';

export interface PickedProduct {
  readonly id: string;
  readonly title: string;
  readonly type: ProductType;
  readonly variants: readonly { readonly id: string; readonly name: string; readonly sku: string }[];
}

interface ProductPickerProps {
  readonly scope: StoreScope | null;
  readonly queryKey: readonly string[];
  readonly request: <T>(path: string, options?: ApiRequestOptions) => Promise<T>;
  readonly texts: {
    readonly searchId: string;
    readonly listId: string;
    readonly noneId: string;
    readonly loadingId: string;
    readonly retryId: string;
  };
  readonly errorIdOf: (error: unknown) => string;
  readonly mayRetry: (error: unknown) => boolean;
  readonly refusalIdOf?: (product: PickedProduct) => string | undefined;
  readonly onPick: (product: PickedProduct) => void;
}

const PRODUCTS_PATH = '/catalog/products';

interface NamedProduct {
  readonly id: string;
  readonly title: string;
}

interface MatchProps<P extends NamedProduct> {
  readonly product: P;
  readonly refusalId: string | undefined;
  readonly storeName: string | undefined;
  readonly onPick: (product: P) => void;
}

function Match<P extends NamedProduct>({ product, refusalId, storeName, onPick }: MatchProps<P>): ReactNode {
  const { i18n } = useLingui();
  return (
    <li className="grid gap-1">
      <TapButton
        variant="outline"
        className="h-auto w-full justify-start whitespace-normal text-start"
        disabled={refusalId !== undefined}
        onClick={() => {
          onPick(product);
        }}
      >
        <span>
          <NameText>{product.title}</NameText>
          {storeName !== undefined && (
            <span className="text-muted-foreground">
              {' · '}
              <NameText>{storeName}</NameText>
            </span>
          )}
        </span>
      </TapButton>
      {refusalId !== undefined && <p className="text-muted-foreground text-sm">{i18n._(refusalId)}</p>}
    </li>
  );
}

interface ProductMatchesProps<P extends NamedProduct> {
  readonly products: readonly P[];
  readonly texts: Pick<ProductPickerProps['texts'], 'listId' | 'noneId'>;
  readonly refusalIdOf?: (product: P) => string | undefined;
  readonly storeNameOf?: (product: P) => string | undefined;
  readonly onPick: (product: P) => void;
}

/** The products a search found, to pick one from, or a sentence that there is none. */
export function ProductMatches<P extends NamedProduct>(props: ProductMatchesProps<P>): ReactNode {
  const { i18n } = useLingui();
  const { products, texts, refusalIdOf, storeNameOf, onPick } = props;
  return (
    <>
      <p role="status" className="text-muted-foreground text-sm empty:hidden">
        {products.length === 0 ? i18n._(texts.noneId) : ''}
      </p>
      <ul className="grid gap-2" aria-label={i18n._(texts.listId)}>
        {products.map((product) => {
          const storeName = storeNameOf?.(product);
          return (
            <Match
              key={`${product.id} ${storeName ?? ''}`}
              product={product}
              refusalId={refusalIdOf?.(product)}
              storeName={storeName}
              onPick={onPick}
            />
          );
        })}
      </ul>
    </>
  );
}

function useProductMatches({ scope, queryKey, request }: ProductPickerProps, text: string) {
  const params = { ...(text === '' ? {} : { q: text }), take: String(PRODUCT_MATCHES_LIMIT) };
  const read = () => request<{ readonly items: readonly PickedProduct[] }>(PRODUCTS_PATH, { params });
  return useQuery({ ...storeQuery([...queryKey, PRODUCTS_PATH], scope, read, params), networkMode: 'always' });
}

function Matches({ text, ...props }: ProductPickerProps & { readonly text: string }): ReactNode {
  const { texts, errorIdOf, mayRetry, refusalIdOf, onPick } = props;
  const { data, error, isError, refetch } = useProductMatches(props, text);
  if (isError) {
    const retry = mayRetry(error) ? () => void refetch() : undefined;
    return <LoadError messageId={errorIdOf(error)} retryId={texts.retryId} onRetry={retry} />;
  }
  if (data === undefined) return <LoadingRows labelId={texts.loadingId} />;
  return <ProductMatches products={data.items} texts={texts} refusalIdOf={refusalIdOf} onPick={onPick} />;
}

interface ProductSearchProps {
  readonly labelId: string;
  readonly children: (text: string) => ReactNode;
}

/** A search box for products, and under it what `children` shows for the text once typing has paused. */
export function ProductSearch({ labelId, children }: ProductSearchProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const [draft, setDraft] = useState('');
  const text = useSettled(draft, PRODUCT_SEARCH_DELAY_MS).trim();
  return (
    <div className="grid max-w-xl gap-3">
      <div className="grid gap-1">
        <Label htmlFor={id}>{i18n._(labelId)}</Label>
        <Input
          id={id}
          type="search"
          className="min-h-11"
          maxLength={PRODUCT_SEARCH_MAX}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
      </div>
      {children(text)}
    </div>
  );
}

/** A search over the open store's products, and its matches to pick one from; it needs `catalog.products.view`. */
export function ProductPicker(props: ProductPickerProps): ReactNode {
  return <ProductSearch labelId={props.texts.searchId}>{(text) => <Matches {...props} text={text} />}</ProductSearch>;
}
