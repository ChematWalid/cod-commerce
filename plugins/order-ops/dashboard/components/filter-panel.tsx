import {
  AssigneeField,
  type Choice,
  ChoiceField,
  CommitField,
  type StoreScope,
  useHeldPermissions,
} from '@cod/plugin-merchant-shell/shell-api';
import {
  ORDER_DELIVERY_TYPES,
  ORDER_PARCEL_FILTERS,
  ORDER_STATUSES,
  ORDER_STOCK_FILTERS,
  type OrderListQuery,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { OFFERS_VIEW_KEY, PRODUCTS_VIEW_KEY, STOCK_WARNINGS_KEY } from '../constants';
import { useOfferOptions } from '../hooks/use-filter-options';
import { usePlaceNames } from '../hooks/use-place-names';
import { listFieldOf } from '../model/order-filters';
import { DELIVERY_LABEL_IDS } from '../model/order-row-view';
import { STATUS_LABEL_IDS } from '../model/status-pill';
import { ProductFilter } from './product-filter';

interface FieldsProps {
  readonly query: OrderListQuery;
  readonly onChange: (change: Partial<OrderListQuery>) => void;
}

interface ScopedFieldsProps extends FieldsProps {
  readonly scope: StoreScope | null;
}

interface FilterPanelProps extends ScopedFieldsProps {
  readonly customStatuses: readonly Choice[];
}

const DUPLICATE_CHOICES = [
  { value: 'only', labelId: 'order-ops.duplicates-only' },
  { value: 'hide', labelId: 'order-ops.duplicates-hide' },
] as const;
const DISCOUNT_CHOICES = [
  { value: 'true', labelId: 'order-ops.discount-yes' },
  { value: 'false', labelId: 'order-ops.discount-no' },
] as const;
const LISTED_STATUSES = ORDER_STATUSES.filter((status) => status !== 'abandoned');
const numberOf = (text: string | undefined): number | undefined => (text === undefined ? undefined : Number(text));

/** The built-in statuses and the business's own custom ones. */
function StatusFields({
  query,
  customStatuses,
  onChange,
}: FieldsProps & { readonly customStatuses: readonly Choice[] }): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <ChoiceField
        label={i18n._('order-ops.filter-status')}
        anyLabel={i18n._('order-ops.filter-any')}
        value={query.statuses?.[0]}
        choices={LISTED_STATUSES.map((value) => ({ value, label: i18n._(STATUS_LABEL_IDS[value]) }))}
        onChange={(value) => {
          // shortcut: one status at a time here; the URL and API take several, add a multi-select when asked.
          onChange({ statuses: value === undefined ? undefined : [value] });
        }}
      />
      {customStatuses.length > 0 && (
        <ChoiceField
          label={i18n._('order-ops.filter-custom-status')}
          anyLabel={i18n._('order-ops.filter-any')}
          value={query.customStatusId}
          choices={customStatuses}
          onChange={(customStatusId) => {
            onChange({ customStatusId: listFieldOf('customStatusId', customStatusId) });
          }}
        />
      )}
    </>
  );
}

/** Where the order goes: the wilaya (named from the public reference) and the delivery type. */
function PlaceFields({ query, onChange }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  const { wilayaNames, wilayasPending } = usePlaceNames([]);
  return (
    <>
      <ChoiceField
        label={i18n._('order-ops.filter-wilaya')}
        anyLabel={i18n._('order-ops.filter-any')}
        value={query.wilayaCodes?.[0]}
        choices={[...wilayaNames].map(([value, label]) => ({ value, label }))}
        disabled={wilayasPending}
        onChange={(code) => {
          // shortcut: one wilaya at a time, like the status.
          onChange({ wilayaCodes: code === undefined ? undefined : [code] });
        }}
      />
      <ChoiceField
        label={i18n._('order-ops.filter-delivery')}
        anyLabel={i18n._('order-ops.filter-any')}
        value={query.deliveryType}
        choices={ORDER_DELIVERY_TYPES.map((value) => ({ value, label: i18n._(DELIVERY_LABEL_IDS[value] ?? value) }))}
        onChange={(deliveryType) => {
          onChange({ deliveryType });
        }}
      />
    </>
  );
}

/** Who handles it and which duplicates show. */
function HandlingFields({ scope, query, onChange }: ScopedFieldsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <AssigneeField
        scope={scope}
        labels={{
          field: i18n._('order-ops.filter-assignee'),
          any: i18n._('order-ops.filter-any'),
          me: i18n._('order-ops.assignee-me'),
          none: i18n._('order-ops.assignee-none'),
        }}
        value={query.assignee}
        onChange={(assignee) => {
          onChange({ assignee: listFieldOf('assignee', assignee) });
        }}
      />
      <ChoiceField
        label={i18n._('order-ops.filter-duplicates')}
        anyLabel={i18n._('order-ops.filter-any')}
        value={query.duplicates}
        choices={DUPLICATE_CHOICES.map(({ value, labelId }) => ({ value, label: i18n._(labelId) }))}
        onChange={(duplicates) => {
          onChange({ duplicates });
        }}
      />
    </>
  );
}

function StockField({ scope, query, onChange }: ScopedFieldsProps): ReactNode {
  const { i18n } = useLingui();
  if (!useHeldPermissions(scope).has(STOCK_WARNINGS_KEY)) return null;
  return (
    <ChoiceField
      label={i18n._('order-ops.filter-stock')}
      anyLabel={i18n._('order-ops.filter-any')}
      value={query.stock}
      choices={ORDER_STOCK_FILTERS.map((value) => ({ value, label: i18n._('order-ops.stock-short') }))}
      onChange={(stock) => {
        onChange({ stock });
      }}
    />
  );
}

function ParcelField({ query, onChange }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ChoiceField
      label={i18n._('order-ops.filter-parcel')}
      anyLabel={i18n._('order-ops.filter-any')}
      value={query.parcel}
      choices={ORDER_PARCEL_FILTERS.map((value) => ({ value, label: i18n._('order-ops.parcel-filter-in-doubt') }))}
      onChange={(parcel) => {
        onChange(parcel === undefined ? { parcel } : { parcel, tab: 'all' });
      }}
    />
  );
}

/** Product and offer: each needs its own read, so each shows only to a caller who may make it. */
function CatalogFields({ scope, query, onChange }: ScopedFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const held = useHeldPermissions(scope);
  const offers = useOfferOptions(held.has(OFFERS_VIEW_KEY) ? scope : null);
  const choices = (offers.data ?? []).map(({ id, title }) => ({ value: id, label: title }));
  return (
    <>
      {held.has(PRODUCTS_VIEW_KEY) && (
        <ProductFilter
          scope={scope}
          productId={query.productId}
          onChange={(productId) => {
            onChange({ productId: listFieldOf('productId', productId) });
          }}
        />
      )}
      {choices.length > 0 && (
        <ChoiceField
          label={i18n._('order-ops.filter-offer')}
          anyLabel={i18n._('order-ops.filter-any')}
          value={query.offerId}
          choices={choices}
          onChange={(offerId) => {
            onChange({ offerId: listFieldOf('offerId', offerId) });
          }}
        />
      )}
    </>
  );
}

/** What the order cost: the promo code, whether a discount applied, and how many items it holds. */
function BasketFields({ query, onChange }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <CommitField
        label={i18n._('order-ops.filter-promo-code')}
        value={query.promoCode}
        onCommit={(promoCode) => {
          onChange({ promoCode });
        }}
      />
      <ChoiceField
        label={i18n._('order-ops.filter-discount')}
        anyLabel={i18n._('order-ops.filter-any')}
        value={query.hasDiscount === undefined ? undefined : String(query.hasDiscount)}
        choices={DISCOUNT_CHOICES.map(({ value, labelId }) => ({ value, label: i18n._(labelId) }))}
        onChange={(value) => {
          onChange({ hasDiscount: value === undefined ? undefined : value === 'true' });
        }}
      />
      <CommitField
        label={i18n._('order-ops.filter-items-min')}
        type="number"
        value={query.itemCountMin?.toString()}
        onCommit={(value) => {
          onChange({ itemCountMin: numberOf(value) });
        }}
      />
      <CommitField
        label={i18n._('order-ops.filter-items-max')}
        type="number"
        value={query.itemCountMax?.toString()}
        onCommit={(value) => {
          onChange({ itemCountMax: numberOf(value) });
        }}
      />
    </>
  );
}

/** Every filter of the panel; each change applies at once, as the search does, and shows as a chip. */
export function FilterPanel({ scope, query, customStatuses, onChange }: FilterPanelProps): ReactNode {
  return (
    <>
      <StatusFields query={query} customStatuses={customStatuses} onChange={onChange} />
      <PlaceFields query={query} onChange={onChange} />
      <HandlingFields scope={scope} query={query} onChange={onChange} />
      <StockField scope={scope} query={query} onChange={onChange} />
      <ParcelField query={query} onChange={onChange} />
      <CatalogFields scope={scope} query={query} onChange={onChange} />
      <BasketFields query={query} onChange={onChange} />
    </>
  );
}
