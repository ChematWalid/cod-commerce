import type { ProductType } from '@cod/shared';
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

interface MatchProps {
  readonly product: PickedProduct;
  readonly refusalId: string | undefined;
  readonly onPick: ProductPickerProps['onPick'];
}

function Match({ product, refusalId, onPick }: MatchProps): ReactNode {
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
        <NameText>{product.title}</NameText>
      </TapButton>
      {refusalId !== undefined && <p className="text-muted-foreground text-sm">{i18n._(refusalId)}</p>}
    </li>
  );
}

function useProductMatches({ scope, queryKey, request }: ProductPickerProps, text: string) {
  const params = { ...(text === '' ? {} : { q: text }), take: String(PRODUCT_MATCHES_LIMIT) };
  const read = () => request<{ readonly items: readonly PickedProduct[] }>(PRODUCTS_PATH, { params });
  return useQuery({ ...storeQuery([...queryKey, PRODUCTS_PATH], scope, read, params), networkMode: 'always' });
}

function Matches({ text, ...props }: ProductPickerProps & { readonly text: string }): ReactNode {
  const { i18n } = useLingui();
  const { texts, errorIdOf, mayRetry, refusalIdOf, onPick } = props;
  const { data, error, isError, refetch } = useProductMatches(props, text);
  if (isError) {
    const retry = mayRetry(error) ? () => void refetch() : undefined;
    return <LoadError messageId={errorIdOf(error)} retryId={texts.retryId} onRetry={retry} />;
  }
  if (data === undefined) return <LoadingRows labelId={texts.loadingId} />;
  return (
    <>
      <p role="status" className="text-muted-foreground text-sm empty:hidden">
        {data.items.length === 0 ? i18n._(texts.noneId) : ''}
      </p>
      <ul className="grid gap-2" aria-label={i18n._(texts.listId)}>
        {data.items.map((product) => (
          <Match key={product.id} product={product} refusalId={refusalIdOf?.(product)} onPick={onPick} />
        ))}
      </ul>
    </>
  );
}

/** A search over the open store's products, and its matches to pick one from; it needs `catalog.products.view`. */
export function ProductPicker(props: ProductPickerProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const [draft, setDraft] = useState('');
  const text = useSettled(draft, PRODUCT_SEARCH_DELAY_MS).trim();
  return (
    <div className="grid max-w-xl gap-3">
      <div className="grid gap-1">
        <Label htmlFor={id}>{i18n._(props.texts.searchId)}</Label>
        <Input
          id={id}
          type="search"
          className="min-h-11"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
      </div>
      <Matches {...props} text={text} />
    </div>
  );
}
