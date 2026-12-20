import { ListSearch, ListToolbar } from '@cod/plugin-merchant-shell/shell-api';
import { CUSTOMER_SEARCH_MAX, CUSTOMER_SORTS, CUSTOMER_STATUS_GROUP_KEYS, CUSTOMER_VIEWS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import {
  activeFilterCount,
  ANY,
  isCustomerSort,
  isCustomerView,
  INITIAL_LIST_STATE,
  type ListState,
  SORT_LABEL_IDS,
  STATUS_GROUP_LABEL_IDS,
  VIEW_LABEL_IDS,
} from '../model/list-state';
import { wilayaOptionsOf } from '../model/view';
import { MoreFilters } from './range-filters';

export interface ListFiltersProps {
  readonly state: ListState;
  readonly stores: readonly { readonly id: string; readonly name: string }[];
  readonly onChange: (change: Partial<ListState>) => void;
  /** False once the API said the caller may not learn ban standings: the Blocked tab is hidden (D4718). */
  readonly standingVisible: boolean;
}

interface Choice {
  readonly value: string;
  readonly label: string;
}

/** A labelled select of "any" and the given choices. */
function ChoiceSelect(props: {
  readonly label: string;
  readonly value: string;
  readonly choices: readonly Choice[];
  readonly anyLabel: string | null;
  readonly onPick: (value: string) => void;
}): ReactNode {
  const id = useId();
  const shown = props.choices.find((choice) => choice.value === props.value)?.label ?? props.anyLabel;
  return (
    <div className="grid w-full gap-1 sm:w-auto">
      <Label htmlFor={id}>{props.label}</Label>
      <Select
        value={props.value}
        onValueChange={(value) => {
          if (value !== null) props.onPick(value);
        }}
      >
        <SelectTrigger id={id} className="w-full sm:w-48">
          <SelectValue>{shown}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {props.anyLabel !== null && <SelectItem value={ANY}>{props.anyLabel}</SelectItem>}
          {props.choices.map((choice) => (
            <SelectItem key={choice.value} value={choice.value}>
              {choice.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** The tabs, Blocked only when the API shows standings; a tab sets the view and returns to page one. */
function ViewTabs({ state, onChange, standingVisible }: ListFiltersProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Tabs
      className="min-w-0"
      value={state.view}
      onValueChange={(next: string) => {
        if (isCustomerView(next)) onChange({ view: next });
      }}
    >
      <TabsList className="h-auto w-full justify-start overflow-x-auto">
        {CUSTOMER_VIEWS.filter((view) => standingVisible || view !== 'blocked').map((view) => (
          <TabsTrigger key={view} value={view} className="min-h-11">
            {i18n._(VIEW_LABEL_IDS[view])}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

/** The name or phone search; a phone search is refused by the server for a viewer who may not see phones. */
function SearchFilter({ state, onChange }: ListFiltersProps): ReactNode {
  const { i18n } = useLingui();
  const searchId = useId();
  return (
    <div className="grid w-full gap-1 sm:w-auto">
      <Label htmlFor={searchId}>{i18n._('customers.search-label')}</Label>
      <ListSearch
        id={searchId}
        label={i18n._('customers.search')}
        maxLength={CUSTOMER_SEARCH_MAX}
        value={state.search}
        onChange={(event) => {
          onChange({ search: event.target.value });
        }}
      />
    </div>
  );
}

/** Store (when there are several), order status and wilaya. */
function ScopeFilters({ state, stores, onChange }: ListFiltersProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {stores.length > 1 && (
        <ChoiceSelect
          label={i18n._('customers.filter-store')}
          value={state.storeId}
          anyLabel={i18n._('customers.all-stores')}
          choices={stores.map(({ id, name }) => ({ value: id, label: name }))}
          onPick={(storeId) => {
            onChange({ storeId });
          }}
        />
      )}
      <ChoiceSelect
        label={i18n._('customers.filter-status')}
        value={state.status}
        anyLabel={i18n._('customers.any-status')}
        choices={CUSTOMER_STATUS_GROUP_KEYS.map((key) => ({ value: key, label: i18n._(STATUS_GROUP_LABEL_IDS[key]) }))}
        onPick={(status) => {
          onChange({ status });
        }}
      />
      <ChoiceSelect
        label={i18n._('customers.filter-wilaya')}
        value={state.wilaya}
        anyLabel={i18n._('customers.all-wilayas')}
        choices={wilayaOptionsOf(i18n.locale).map(({ code, name }) => ({ value: code, label: name }))}
        onPick={(wilaya) => {
          onChange({ wilaya });
        }}
      />
    </>
  );
}

/** The sort field and its direction. */
function SortControls({ state, onChange }: ListFiltersProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <ChoiceSelect
        label={i18n._('customers.sort-by')}
        value={state.sort}
        anyLabel={null}
        choices={CUSTOMER_SORTS.map((sort) => ({ value: sort, label: i18n._(SORT_LABEL_IDS[sort]) }))}
        onPick={(sort) => {
          if (isCustomerSort(sort)) onChange({ sort });
        }}
      />
      <Button
        variant="outline"
        aria-pressed={state.order === 'asc'}
        onClick={() => {
          onChange({ order: state.order === 'asc' ? 'desc' : 'asc' });
        }}
      >
        {i18n._(state.order === 'asc' ? 'customers.order-asc' : 'customers.order-desc')}
      </Button>
    </>
  );
}

/** Search, store, status, wilaya and sort in one aligned row. */
function MainFilters(props: ListFiltersProps): ReactNode {
  return (
    <ListToolbar>
      <SearchFilter {...props} />
      <ScopeFilters {...props} />
      <SortControls {...props} />
    </ListToolbar>
  );
}

/** Tabs, the main filters, the range filters, and "Clear filters" while any filter is on. */
export function ListFilters(props: ListFiltersProps): ReactNode {
  const { i18n } = useLingui();
  const count = activeFilterCount(props.state);
  return (
    <div className="grid gap-3">
      <ViewTabs {...props} />
      <MainFilters {...props} />
      <MoreFilters {...props} />
      {count > 0 && (
        <div className="flex items-center gap-3 text-sm">
          <span role="status">{i18n._('customers.filters-on', { count })}</span>
          <Button
            variant="ghost"
            onClick={() => {
              props.onChange({
                ...INITIAL_LIST_STATE,
                view: props.state.view,
                sort: props.state.sort,
                order: props.state.order,
              });
            }}
          >
            {i18n._('customers.clear-filters')}
          </Button>
        </div>
      )}
    </div>
  );
}
