import { type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Input, Label } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { useSettledText } from '../hooks/use-settled-text';
import { type PickedProduct, useProductMatches } from '../queries';
import { ItemName } from './atoms';
import { LoadError, LoadingRows } from './list-states';

interface ProductPickerProps {
  readonly scope: StoreScope | null;
  readonly takesPacks: boolean;
  readonly onPick: (product: PickedProduct) => void;
}

interface MatchProps extends Omit<ProductPickerProps, 'scope'> {
  readonly product: PickedProduct;
}

function Match({ product, takesPacks, onPick }: MatchProps): ReactNode {
  const { i18n } = useLingui();
  const isRefused = product.type === 'pack' && !takesPacks;
  return (
    <li className="grid gap-1">
      <TapButton
        variant="outline"
        className="h-auto w-full justify-start whitespace-normal text-start"
        disabled={isRefused}
        onClick={() => {
          onPick(product);
        }}
      >
        <ItemName>{product.title}</ItemName>
      </TapButton>
      {isRefused && <p className="text-muted-foreground text-sm">{i18n._('inventory.code-pack-not-counted')}</p>}
    </li>
  );
}

function Matches({ text, scope, ...props }: ProductPickerProps & { readonly text: string }): ReactNode {
  const { i18n } = useLingui();
  const matches = useProductMatches(scope, text);
  if (matches.isError) return <LoadError error={matches.error} onRetry={() => void matches.refetch()} />;
  if (matches.data === undefined) return <LoadingRows />;
  const { items } = matches.data;
  return (
    <>
      <p role="status" className="text-muted-foreground text-sm empty:hidden">
        {items.length === 0 ? i18n._('inventory.no-product') : ''}
      </p>
      <ul className="grid gap-2" aria-label={i18n._('inventory.products')}>
        {items.map((product) => (
          <Match key={product.id} {...props} product={product} />
        ))}
      </ul>
    </>
  );
}

export function ProductPicker(props: ProductPickerProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const [draft, setDraft] = useState('');
  const text = useSettledText(draft).trim();
  return (
    <div className="grid max-w-xl gap-3">
      <div className="grid gap-1">
        <Label htmlFor={id}>{i18n._('inventory.search-product')}</Label>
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
