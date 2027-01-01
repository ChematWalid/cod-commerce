import { DateField, ListToolbar, SelectField, type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type LocationView, STOCK_REASONS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import type { SearchState } from '../hooks/use-search-state';
import type { StockStores } from '../hooks/use-stock-stores';
import { REASON_LABEL_IDS } from '../model/entry-view';
import { DIRECTIONS, type MovementsSearch } from '../model/movements-search';
import { useProduct } from '../queries';
import { ItemName } from './atoms';
import { ProductPicker } from './product-picker';
import { StoreField } from './store-field';

const ANY = 'any';
const DIRECTION_LABEL_IDS = { in: 'inventory.direction-in', out: 'inventory.direction-out' } as const;

interface MovementsFiltersProps extends SearchState<MovementsSearch> {
  readonly scope: StoreScope | null;
  readonly stores: StockStores;
  readonly mayPick: boolean;
  readonly itemName: string | undefined;
  readonly locations: readonly LocationView[];
}

function ProductTitle({ scope, id }: { readonly scope: StoreScope | null; readonly id: string }): ReactNode {
  const { i18n } = useLingui();
  const product = useProduct(scope, id);
  return <ItemName>{product.data?.title ?? i18n._('inventory.one-product')}</ItemName>;
}

function ChosenItem({ scope, search, change, mayPick, itemName }: MovementsFiltersProps): ReactNode {
  const { i18n } = useLingui();
  const { productId, variantId } = search;
  const isTitled = variantId === undefined && productId !== undefined && mayPick;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span>{i18n._('inventory.only-of')}</span>
      <span className="font-medium">
        {isTitled ? (
          <ProductTitle scope={scope} id={productId} />
        ) : (
          <ItemName>{itemName ?? i18n._('inventory.one-product')}</ItemName>
        )}
      </span>
      <TapButton
        variant="outline"
        onClick={() => {
          change({ productId: undefined, variantId: undefined });
        }}
      >
        {i18n._('inventory.every-product')}
      </TapButton>
    </div>
  );
}

function ProductChoice(props: MovementsFiltersProps): ReactNode {
  const { i18n } = useLingui();
  const [isPicking, setIsPicking] = useState(false);
  const { scope, search, change, mayPick } = props;
  if (search.productId !== undefined || search.variantId !== undefined) return <ChosenItem {...props} />;
  if (!mayPick) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      <div>
        <TapButton
          variant="outline"
          aria-expanded={isPicking}
          onClick={() => {
            setIsPicking(!isPicking);
          }}
        >
          {i18n._('inventory.choose-product')}
        </TapButton>
      </div>
      {isPicking && (
        <ProductPicker
          scope={scope}
          takesPacks
          onPick={({ id }) => {
            setIsPicking(false);
            change({ productId: id });
          }}
        />
      )}
    </div>
  );
}

function ReasonAndDirection({ search, change }: SearchState<MovementsSearch>): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <SelectField
        label={i18n._('inventory.reason')}
        value={search.reason ?? ANY}
        choices={[
          { value: ANY, label: i18n._('inventory.reason-any') },
          ...STOCK_REASONS.map((value) => ({ value, label: i18n._(REASON_LABEL_IDS[value]) })),
        ]}
        onChange={(value) => {
          change({ reason: STOCK_REASONS.find((reason) => reason === value) });
        }}
      />
      <SelectField
        label={i18n._('inventory.direction')}
        value={search.direction ?? ANY}
        choices={[
          { value: ANY, label: i18n._('inventory.direction-any') },
          ...DIRECTIONS.map((value) => ({ value, label: i18n._(DIRECTION_LABEL_IDS[value]) })),
        ]}
        onChange={(value) => {
          change({ direction: DIRECTIONS.find((direction) => direction === value) });
        }}
      />
    </>
  );
}

function LocationChoice({ search, change, locations }: MovementsFiltersProps): ReactNode {
  const { i18n } = useLingui();
  if (locations.length === 0) return null;
  return (
    <SelectField
      label={i18n._('inventory.location')}
      value={search.locationId ?? ANY}
      choices={[
        { value: ANY, label: i18n._('inventory.location-any') },
        ...locations.map(({ id, name, isOpen }) => ({
          value: id,
          label: isOpen ? name : i18n._('inventory.location-any-closed', { location: isolateName(name) }),
        })),
      ]}
      onChange={(value) => {
        change({ locationId: value === ANY ? undefined : value });
      }}
    />
  );
}

export function MovementsFilters(props: MovementsFiltersProps): ReactNode {
  const { i18n } = useLingui();
  const { search, change, stores } = props;
  return (
    <div className="grid grid-cols-1 gap-3">
      <ListToolbar>
        <ReasonAndDirection search={search} change={change} />
        <LocationChoice {...props} />
        <DateField
          label={i18n._('inventory.from')}
          value={search.from}
          max={search.to}
          onChange={(from) => {
            change({ from });
          }}
        />
        <DateField
          label={i18n._('inventory.to')}
          value={search.to}
          min={search.from}
          onChange={(to) => {
            change({ to });
          }}
        />
        <StoreField
          stores={stores}
          onChange={(choice) => {
            change({ stores: choice, locationId: undefined });
          }}
        />
      </ListToolbar>
      <ProductChoice {...props} />
    </div>
  );
}
