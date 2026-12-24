import { ORDER_COMMENT_MAX_LENGTH } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { arrivalOf, type Draft, type ExpectedProduct, setDamaged, setMissing, splitTotalsOf } from '../model/split';
import { ProductName, TapButton } from './atoms';
import { QuantityField } from './quantity-field';

/** What staff have filled in of a return so far. */
export interface ProcessDraft {
  readonly arrivals: Draft;
  /** Whether "Didn't arrive" is asked; hidden, it counts nothing. */
  readonly asksMissing: boolean;
  readonly notes: string;
}

export const EMPTY_DRAFT: ProcessDraft = { arrivals: {}, asksMissing: false, notes: '' };

interface FieldsProps {
  readonly products: readonly ExpectedProduct[];
  readonly draft: ProcessDraft;
  readonly onChange: (draft: ProcessDraft) => void;
}

function ProductFields({ product, draft, onChange }: Omit<FieldsProps, 'products'> & { product: ExpectedProduct }) {
  const { i18n } = useLingui();
  const { arrivals, asksMissing } = draft;
  const { damaged, missing } = arrivalOf(arrivals, product.variantId);
  const name = product.label ?? i18n._('returns.item-unnamed');
  return (
    <fieldset className="grid gap-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">
        <ProductName label={product.label} />
      </legend>
      <p className="text-sm">{i18n._('returns.expected', { quantity: product.quantity })}</p>
      <div className="flex flex-wrap gap-3">
        <QuantityField
          label={i18n._('returns.damaged')}
          product={name}
          value={damaged}
          max={product.quantity - missing}
          fullHint={i18n._('returns.all-missing')}
          onChange={(value) => {
            onChange({ ...draft, arrivals: setDamaged(arrivals, product, value) });
          }}
        />
        {asksMissing && (
          <QuantityField
            label={i18n._('returns.missing')}
            product={name}
            value={missing}
            max={product.quantity}
            hint={i18n._('returns.missing-hint')}
            onChange={(value) => {
              onChange({ ...draft, arrivals: setMissing(arrivals, product, value) });
            }}
          />
        )}
      </div>
    </fieldset>
  );
}

/** Closing the question forgets its answers: nothing hidden may move units. */
const toggledMissing = (draft: ProcessDraft, products: readonly ExpectedProduct[]): ProcessDraft => {
  if (!draft.asksMissing) return { ...draft, asksMissing: true };
  const arrivals = products.reduce((held, product) => setMissing(held, product, 0), draft.arrivals);
  return { ...draft, asksMissing: false, arrivals };
};

function LiveSplit({ products, draft }: Pick<FieldsProps, 'products' | 'draft'>): ReactNode {
  const { i18n } = useLingui();
  const totals = splitTotalsOf(products, draft.arrivals);
  return (
    <p aria-live="polite" aria-atomic="true" className="text-sm font-medium tabular-nums">
      {i18n._('returns.split', totals)}
      {totals.missing > 0 && ` · ${i18n._('returns.split-missing', totals)}`}
    </p>
  );
}

/** What arrived of each product, how much is damaged, and the team's notes. */
export function ProcessFields({ products, draft, onChange }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-3">
      {products.map((product) => (
        <ProductFields key={product.variantId} product={product} draft={draft} onChange={onChange} />
      ))}
      <TapButton
        variant="ghost"
        className="justify-self-start"
        aria-expanded={draft.asksMissing}
        onClick={() => {
          onChange(toggledMissing(draft, products));
        }}
      >
        {i18n._('returns.ask-missing')}
      </TapButton>
      <LiveSplit products={products} draft={draft} />
      <div className="grid gap-1">
        <Label htmlFor={id}>{i18n._('returns.notes')}</Label>
        <Textarea
          id={id}
          aria-describedby={`${id}-hint`}
          maxLength={ORDER_COMMENT_MAX_LENGTH}
          value={draft.notes}
          onChange={(event) => {
            onChange({ ...draft, notes: event.target.value });
          }}
        />
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {i18n._('returns.notes-hint')}
        </p>
      </div>
    </div>
  );
}
