import { LtrRun, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { ProductType } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Skeleton,
} from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { Money } from '../../order-detail/components/atoms';
import { PRODUCT_PICKER_TEST_ID, PRODUCT_SEARCH_DELAY_MS } from '../constants';
import type { PickerProductDto, PickerVariantDto } from '../dto';
import { useDebounced } from '../hooks/use-debounced';
import { type LineDraft, lineOfVariant } from '../model/form';
import { useProductSearch } from '../queries';

const PACK_TYPE: ProductType = 'pack';

interface PickedVariant {
  readonly line: LineDraft;
  readonly isPack: boolean;
}

type Picked = ReadonlyMap<string, PickedVariant>;

export interface PickedGoods {
  readonly lines: readonly LineDraft[];
  readonly packs: readonly LineDraft[];
}

function goodsOf(picked: Picked): PickedGoods {
  const linesOf = (wantsPacks: boolean) =>
    [...picked.values()].filter(({ isPack }) => isPack === wantsPacks).map(({ line }) => line);
  return { lines: linesOf(false), packs: linesOf(true) };
}

interface VariantRowProps {
  readonly product: PickerProductDto;
  readonly variant: PickerVariantDto;
  readonly checked: boolean;
  readonly onToggle: (on: boolean) => void;
}

function VariantRow({ product, variant, checked, onToggle }: VariantRowProps): ReactNode {
  const line = lineOfVariant(product, variant);
  return (
    <label className="hover:bg-accent has-[:focus-visible]:ring-ring/50 flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 has-[:focus-visible]:ring-[3px]">
      <Checkbox
        checked={checked}
        onCheckedChange={(on) => {
          onToggle(on);
        }}
      />
      <span className="min-w-0 flex-1">
        <span className="block text-sm break-words">
          <bdi>{variant.name === '' || variant.name === product.title ? product.title : variant.name}</bdi>
        </span>
        {line.sku !== null && (
          <span className="text-muted-foreground block text-xs">
            <LtrRun>{line.sku}</LtrRun>
          </span>
        )}
      </span>
      <span className="shrink-0 text-sm">
        <Money amount={variant.price} />
      </span>
    </label>
  );
}

interface ResultsProps {
  readonly products: readonly PickerProductDto[];
  readonly picked: Picked;
  readonly onToggle: (product: PickerProductDto, variant: PickerVariantDto, on: boolean) => void;
}

function Results({ products, picked, onToggle }: ResultsProps): ReactNode {
  return (
    <ul className="grid max-h-[50vh] gap-3 overflow-y-auto">
      {products.map((product) => (
        <li key={product.id}>
          <p className="px-2 text-sm font-medium break-words">
            <bdi>{product.title}</bdi>
          </p>
          <ul>
            {product.variants
              .filter((variant) => !variant.isHidden)
              .map((variant) => (
                <li key={variant.id}>
                  <VariantRow
                    product={product}
                    variant={variant}
                    checked={picked.has(variant.id)}
                    onToggle={(on) => {
                      onToggle(product, variant, on);
                    }}
                  />
                </li>
              ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function Body({
  scope,
  term,
  picked,
  onToggle,
}: Omit<ResultsProps, 'products'> & {
  readonly scope: StoreScope | null;
  readonly term: string;
}): ReactNode {
  const { i18n } = useLingui();
  const search = useProductSearch(scope, term);
  if (term.trim() === '')
    return <p className="text-muted-foreground text-sm">{i18n._('order-ops.form-picker-prompt')}</p>;
  if (search.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3">
        <p className="text-destructive text-sm">{i18n._('order-ops.error-load')}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void search.refetch()}>
          {i18n._('order-ops.retry')}
        </Button>
      </div>
    );
  }
  if (search.data === undefined) {
    return (
      <div role="status" aria-busy="true" aria-label={i18n._('order-ops.loading')} className="grid gap-2">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }
  if (search.data.length === 0) {
    return <p className="text-muted-foreground text-sm">{i18n._('order-ops.form-picker-none')}</p>;
  }
  return <Results products={search.data} picked={picked} onToggle={onToggle} />;
}

function PickerFooter({
  count,
  onAdd,
  onClose,
}: {
  readonly count: number;
  readonly onAdd: () => void;
  readonly onClose: () => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onClose}>
        {i18n._('order-ops.cancel')}
      </Button>
      <Button type="button" disabled={count === 0} onClick={onAdd}>
        {i18n._('order-ops.form-picker-add', { count })}
      </Button>
    </DialogFooter>
  );
}

function SearchBox({
  value,
  onValue,
}: {
  readonly value: string;
  readonly onValue: (value: string) => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <Input
      type="search"
      className="min-h-11 w-full"
      aria-label={i18n._('order-ops.form-picker-search')}
      placeholder={i18n._('order-ops.form-picker-search')}
      value={value}
      onChange={(event) => {
        onValue(event.target.value);
      }}
    />
  );
}

function usePicked() {
  const [picked, setPicked] = useState<Picked>(new Map());
  const toggle: ResultsProps['onToggle'] = (product, variant, on) => {
    const next = new Map(picked);
    if (on) next.set(variant.id, { line: lineOfVariant(product, variant), isPack: product.type === PACK_TYPE });
    else next.delete(variant.id);
    setPicked(next);
  };
  return { picked, toggle };
}

interface ProductPickerDialogProps {
  readonly scope: StoreScope | null;
  readonly onAdd: (goods: PickedGoods) => void;
  readonly onClose: () => void;
}

export function ProductPickerDialog({ scope, onAdd, onClose }: ProductPickerDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [term, setTerm] = useState('');
  const { picked, toggle } = usePicked();
  const settled = useDebounced(term, PRODUCT_SEARCH_DELAY_MS);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent data-testid={PRODUCT_PICKER_TEST_ID}>
        <DialogHeader>
          <DialogTitle>{i18n._('order-ops.form-picker-title')}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3" aria-live="polite">
          <SearchBox value={term} onValue={setTerm} />
          <Body scope={scope} term={settled} picked={picked} onToggle={toggle} />
        </div>
        <PickerFooter
          count={picked.size}
          onClose={onClose}
          onAdd={() => {
            onAdd(goodsOf(picked));
            onClose();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
