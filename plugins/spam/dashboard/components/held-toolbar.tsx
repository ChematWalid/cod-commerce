import { ListSearch, ListToolbar } from '@cod/plugin-merchant-shell/shell-api';
import { SPAM_SEARCH_MAX } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Badge,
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
import { ALL_STORES, HELD_VIEWS, type HeldListState, type HeldView, isHeldView } from '../model/held-list-state';

/** A store of the filter: its name and how many submits it holds now. */
export interface StoreOption {
  readonly id: string;
  readonly name: string;
  readonly heldCount: number;
}

interface HeldToolbarProps {
  readonly state: HeldListState;
  /** Undefined until the held counts are read. */
  readonly stores: readonly StoreOption[] | undefined;
  readonly onChange: (change: Partial<HeldListState>) => void;
}

const VIEW_LABEL_IDS: Readonly<Record<HeldView, string>> = {
  list: 'spam.view-list',
  devices: 'spam.view-devices',
};

/**
 * The one filter: the store, each with its held count (issue 491 facet counts). Disabled until the stores are there: a
 * select whose options change while it is open closes itself (issue 687).
 */
function StoreFilter({ state, stores, onChange }: HeldToolbarProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const picked = stores?.find((store) => store.id === state.storeId);
  const shown =
    picked === undefined
      ? i18n._('spam.all-stores')
      : i18n._('spam.store-option', { name: picked.name, count: picked.heldCount });
  return (
    <div className="grid w-full gap-1 sm:w-auto">
      <Label htmlFor={id}>{i18n._('spam.store-filter')}</Label>
      <Select
        value={state.storeId}
        disabled={stores === undefined}
        onValueChange={(storeId) => {
          if (storeId !== null) onChange({ storeId });
        }}
      >
        <SelectTrigger id={id} className="w-full sm:w-64">
          <SelectValue>{shown}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_STORES}>{i18n._('spam.all-stores')}</SelectItem>
          {stores?.map((store) => (
            <SelectItem key={store.id} value={store.id}>
              {i18n._('spam.store-option', { name: store.name, count: store.heldCount })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** The device the list is narrowed to ("Show orders"), as a removable chip. */
function DeviceChip({ onClear }: { readonly onClear: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Badge variant="outline" className="gap-1">
      {i18n._('spam.device-filter')}
      <Button size="sm" variant="ghost" className="h-6 px-2" onClick={onClear}>
        {i18n._('spam.device-filter-clear')}
      </Button>
    </Badge>
  );
}

/** List or By device; switching view drops the device narrowing. */
function ViewTabs({ view, onChange }: { readonly view: HeldView; readonly onChange: HeldToolbarProps['onChange'] }) {
  const { i18n } = useLingui();
  return (
    <Tabs
      value={view}
      onValueChange={(next: string) => {
        if (isHeldView(next)) onChange({ view: next, deviceKey: undefined });
      }}
    >
      <TabsList>
        {HELD_VIEWS.map((value) => (
          <TabsTrigger key={value} value={value}>
            {i18n._(VIEW_LABEL_IDS[value])}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

/** The search over buyer names (and phones when allowed), labelled like the store filter beside it. */
function SearchField({ state, onChange }: HeldToolbarProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid w-full gap-1 sm:w-auto">
      <Label htmlFor={id}>{i18n._('spam.search-label')}</Label>
      <ListSearch
        id={id}
        label={i18n._('spam.search')}
        maxLength={SPAM_SEARCH_MAX}
        value={state.search}
        onChange={(event) => {
          onChange({ search: event.target.value });
        }}
      />
    </div>
  );
}

/** List or By device, then the store filter and, in the list, the search, on one aligned row. */
export function HeldToolbar(props: HeldToolbarProps): ReactNode {
  const { state, onChange } = props;
  return (
    <div className="grid gap-3">
      <ViewTabs view={state.view} onChange={onChange} />
      <ListToolbar>
        <StoreFilter {...props} />
        {state.view === 'list' && <SearchField {...props} />}
        {state.deviceKey !== undefined && (
          <DeviceChip
            onClear={() => {
              onChange({ deviceKey: undefined });
            }}
          />
        )}
      </ListToolbar>
    </div>
  );
}
