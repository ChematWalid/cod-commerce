import { ORDER_COMMENT_MAX_LENGTH, type ReturnRow } from '@cod/shared';
import { type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Label, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { arrivalOf, type Draft, type ExpectedProduct, setDamaged, setMissing, splitTotalsOf } from '../model/split';
import { FromPacks, ProductName } from './atoms';
import { LocationField } from './location-field';
import { QuantityField } from './quantity-field';

/** What staff have filled in of a return so far. */
export interface ProcessDraft {
  readonly arrivals: Draft;
  /** Whether "Didn't arrive" is asked; hidden, it counts nothing. */
  readonly asksMissing: boolean;
  readonly notes: string;
  /** Where the good units go; null: where the parcel left from. */
  readonly locationId: string | null;
}

export const EMPTY_DRAFT: ProcessDraft = { arrivals: {}, asksMissing: false, notes: '', locationId: null };

/** Where a unit that did not arrive stays counted: an undelivered parcel's with the carrier, delivered goods as sold. */
const MISSING_HINT_IDS: Readonly<Record<ReturnRow['kind'], string>> = {
  undelivered: 'returns.missing-hint',
  'after-delivery': 'returns.missing-hint-delivered',
  exchange: 'returns.missing-hint-delivered',
  refused: 'returns.missing-hint',
};

interface FieldsProps {
  readonly scope: StoreScope | null;
  readonly kind: ReturnRow['kind'];
  readonly products: readonly ExpectedProduct[];
  readonly draft: ProcessDraft;
  readonly onChange: (draft: ProcessDraft) => void;
}

type ProductFieldsProps = Omit<FieldsProps, 'products' | 'scope'> & { readonly product: ExpectedProduct };

function MissingField({ kind, product, draft, onChange }: ProductFieldsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <QuantityField
      label={i18n._('returns.missing')}
      product={product.label ?? i18n._('returns.item-unnamed')}
      value={arrivalOf(draft.arrivals, product.variantId).missing}
      max={product.quantity}
      hint={i18n._(MISSING_HINT_IDS[kind])}
      onChange={(value) => {
        onChange({ ...draft, arrivals: setMissing(draft.arrivals, product, value) });
      }}
    />
  );
}

function ProductFields({ kind, product, draft, onChange }: ProductFieldsProps) {
  const { i18n } = useLingui();
  const { arrivals, asksMissing } = draft;
  const { damaged, missing } = arrivalOf(arrivals, product.variantId);
  const name = product.label ?? i18n._('returns.item-unnamed');
  return (
    <fieldset className="grid gap-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">
        <ProductName label={product.label} />
        <FromPacks packs={product.packs} />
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
        {asksMissing && <MissingField {...{ kind, product, draft, onChange }} />}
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

function NotesField({ draft, onChange }: Pick<FieldsProps, 'draft' | 'onChange'>): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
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
  );
}

/** What arrived of each product, how much is damaged, and the team's notes. */
export function ProcessFields({ kind, products, draft, onChange, scope }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-3">
      {products.map((product) => (
        <ProductFields key={product.variantId} {...{ kind, product, draft, onChange }} />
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
      <LocationField
        scope={scope}
        value={draft.locationId}
        onChoose={(locationId) => {
          onChange({ ...draft, locationId });
        }}
      />
      <NotesField draft={draft} onChange={onChange} />
    </div>
  );
}
