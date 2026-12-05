import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import type { OrderListQuery } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge, Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import {
  FILTER_CHIP_TEST_ID,
  FILTER_CLEAR_TEST_ID,
  OFFERS_VIEW_KEY,
  PRODUCTS_VIEW_KEY,
  TEAM_VIEW_KEY,
} from '../constants';
import { useMemberOptions, useOfferOptions, useProductTitle } from '../hooks/use-filter-options';
import { usePlaceNames } from '../hooks/use-place-names';
import { clearOf, valueNamerOf } from '../model/filter-value-names';
import { type FilterChip, filterChipsOf, removalOf } from '../model/order-filters';

interface FilterChipsProps {
  readonly scope: StoreScope | null;
  readonly query: OrderListQuery;
  readonly customStatusNames: ReadonlyMap<string, string>;
  readonly onChange: (change: Partial<OrderListQuery>) => void;
}

/** Every filter that has chips, with the names its source gives; a source the caller may not read is left out. */
function useChips({ scope, query, customStatusNames }: Omit<FilterChipsProps, 'onChange'>) {
  const { i18n } = useLingui();
  const held = useHeldPermissions(scope);
  const { wilayaNames } = usePlaceNames([]);
  const offers = useOfferOptions(held.has(OFFERS_VIEW_KEY) ? scope : null);
  const members = useMemberOptions(held.has(TEAM_VIEW_KEY) ? scope : null);
  const product = useProductTitle(held.has(PRODUCTS_VIEW_KEY) ? scope : null, query.productId);
  const nameOf = valueNamerOf({
    text: (id) => i18n._(id),
    customStatuses: customStatusNames,
    wilayas: wilayaNames,
    offers: offers.data,
    members: members.data,
    productTitle: product.data,
  });
  return filterChipsOf(query, nameOf);
}

interface ChipProps {
  readonly chip: FilterChip;
  readonly onRemove: () => void;
}

/** One active filter: its name and value, and a button that removes it. */
function ChipItem({ chip, onRemove }: ChipProps): ReactNode {
  const { i18n } = useLingui();
  const label = i18n._(chip.labelId);
  return (
    <li>
      <Badge variant="outline" data-testid={FILTER_CHIP_TEST_ID} className="gap-2 ps-3 pe-1">
        <span>
          {label}: <bdi>{chip.value}</bdi>
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="size-6"
          aria-label={i18n._('order-ops.filter-remove', { filter: label })}
          onClick={onRemove}
        >
          ×
        </Button>
      </Badge>
    </li>
  );
}

/** The filters that narrow the list, each a chip that removes itself, and "Clear all". Nothing when none is on. */
export function FilterChips({ onChange, ...sources }: FilterChipsProps): ReactNode {
  const { i18n } = useLingui();
  const chips = useChips(sources);
  if (chips.length === 0) return null;
  return (
    <ul aria-label={i18n._('order-ops.filters-active')} className="flex flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <ChipItem
          key={chip.id}
          chip={chip}
          onRemove={() => {
            onChange(removalOf(chip));
          }}
        />
      ))}
      <li>
        <Button
          variant="ghost"
          size="sm"
          data-testid={FILTER_CLEAR_TEST_ID}
          onClick={() => {
            onChange(clearOf(chips));
          }}
        >
          {i18n._('order-ops.filters-clear-all')}
        </Button>
      </li>
    </ul>
  );
}
