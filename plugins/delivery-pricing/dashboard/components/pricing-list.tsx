import {
  ConfirmDeleteDialog,
  ListPager,
  storePathFor,
  type StoreScope,
  type SwitchableStoreView,
} from '@cod/plugin-merchant-shell/shell-api';
import { FEE_GROUP_LIST_PAGE_SIZE, FEE_GROUP_NAME_MAX } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button, Input, Label } from '@vendure/dashboard';
import { type ReactNode, useDeferredValue, useEffect, useId, useState } from 'react';
import {
  ADD_PRICING_TEST_ID,
  CREATE_PRICING_KEY,
  NEW_PRICING_PATH,
  PRICING_EMPTY_TEST_ID,
  PRICING_LIST_TEST_ID,
  pricingPathOf,
} from '../constants';
import type { FeeGroupSummaryDto } from '../dto';
import { useDuplicatePricing } from '../hooks/use-bulk-writes';
import { useDeletePricing } from '../hooks/use-pricing-writes';
import { errorMessageIdOf, pageWithin, type PricingListQuery, type PricingRowAction } from '../model/list-view';
import { useFeeGroups } from '../queries';
import { CopyDialog } from './copy-dialog';
import { PricingTable } from './pricing-table';

const PAGER_PROPS = {
  pageSize: FEE_GROUP_LIST_PAGE_SIZE,
  previousId: 'delivery-pricing.page-previous',
  nextId: 'delivery-pricing.page-next',
} as const;

/** What the delete confirmation shows: the group's name and the catalogue ids. */
const DELETE_DIALOG_PROPS = {
  nameOf: (group: FeeGroupSummaryDto) => group.name,
  messageIds: {
    title: 'delivery-pricing.delete-heading',
    body: 'delivery-pricing.delete-body',
    cancel: 'delivery-pricing.cancel',
    confirm: 'delivery-pricing.action-delete',
  },
};

interface PricingListProps {
  readonly store: SwitchableStoreView;
  readonly scope: StoreScope | null;
  readonly held: ReadonlySet<string>;
}

/** The store the list answers for: the active store, shown as the list's filter (switched from the top bar). */
function StoreFilter({ store }: { readonly store: SwitchableStoreView }): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{i18n._('delivery-pricing.store-filter')}</Label>
      <Input id={id} className="max-w-xs" value={store.name} readOnly />
    </div>
  );
}

interface ListBodyProps {
  readonly groups: ReturnType<typeof useFeeGroups>;
  readonly searched: boolean;
  readonly held: ReadonlySet<string>;
  readonly onAction: (action: PricingRowAction, group: FeeGroupSummaryDto) => void;
}

function ListBody({ groups, searched, held, onAction }: ListBodyProps): ReactNode {
  const { i18n } = useLingui();
  if (groups.isError) return <p role="alert">{i18n._(errorMessageIdOf(groups.error))}</p>;
  if (!groups.isSuccess) return <p>{i18n._('delivery-pricing.loading')}</p>;
  if (groups.data.items.length === 0) {
    return (
      <p data-testid={PRICING_EMPTY_TEST_ID} className="text-muted-foreground py-8 text-center text-sm">
        {i18n._(searched ? 'delivery-pricing.no-match' : 'delivery-pricing.empty')}
      </p>
    );
  }
  return <PricingTable groups={groups.data.items} held={held} onAction={onAction} />;
}

/** Edit and View open the editor; Copy asks the copy's name (D3140); Delete asks first. */
function useRowActions(store: SwitchableStoreView, scope: StoreScope | null) {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<FeeGroupSummaryDto | null>(null);
  const [copying, setCopying] = useState<FeeGroupSummaryDto | null>(null);
  const remove = useDeletePricing(scope, () => {
    setDeleting(null);
  });
  const copy = useDuplicatePricing(scope, () => {
    setCopying(null);
  });
  const onAction = (action: PricingRowAction, group: FeeGroupSummaryDto): void => {
    if (action === 'delete') setDeleting(group);
    else if (action === 'copy') setCopying(group);
    else void navigate({ to: storePathFor(pricingPathOf(group.id), store.id) });
  };
  return { onAction, deleting, setDeleting, remove, copying, setCopying, copy };
}

/** A delete can empty the last page: the list then shows the new last page, not an empty state. */
function usePageWithinTotal(
  total: number | undefined,
  setQuery: (update: (shown: PricingListQuery) => PricingListQuery) => void,
): void {
  useEffect(() => {
    if (total === undefined) return;
    setQuery((shown) => {
      const page = pageWithin(shown.page, total);
      return page === shown.page ? shown : { ...shown, page };
    });
  }, [total, setQuery]);
}

interface ToolbarProps {
  readonly store: SwitchableStoreView;
  readonly held: ReadonlySet<string>;
  readonly search: string;
  readonly onSearch: (search: string) => void;
}

/** The store filter and the name search at the start, Add pricing option at the end (create key only). */
function Toolbar({ store, held, search, onSearch }: ToolbarProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <StoreFilter store={store} />
        <Input
          type="search"
          className="max-w-xs"
          aria-label={i18n._('delivery-pricing.search')}
          placeholder={i18n._('delivery-pricing.search')}
          maxLength={FEE_GROUP_NAME_MAX}
          value={search}
          onChange={(event) => {
            onSearch(event.target.value);
          }}
        />
      </div>
      {held.has(CREATE_PRICING_KEY) && (
        <Button data-testid={ADD_PRICING_TEST_ID} render={<Link to={storePathFor(NEW_PRICING_PATH, store.id)} />}>
          {i18n._('delivery-pricing.add')}
        </Button>
      )}
    </div>
  );
}

/** The copy and delete dialogs of the row being acted on, if any. */
function RowDialogs({ rows }: { readonly rows: ReturnType<typeof useRowActions> }): ReactNode {
  return (
    <>
      {rows.copying !== null && (
        <CopyDialog
          key={rows.copying.id}
          group={rows.copying}
          pending={rows.copy.isPending}
          onConfirm={(name) => {
            if (rows.copying !== null) rows.copy.mutate({ groupId: rows.copying.id, name });
          }}
          onClose={() => {
            rows.setCopying(null);
          }}
        />
      )}
      <ConfirmDeleteDialog
        item={rows.deleting}
        {...DELETE_DIALOG_PROPS}
        pending={rows.remove.isPending}
        onConfirm={(group) => {
          rows.remove.mutate(group.id);
        }}
        onClose={() => {
          rows.setDeleting(null);
        }}
      />
    </>
  );
}

/** The Delivery pricing tab: the store filter, the search, Add pricing option, the table and its pager (captured). */
export function PricingList({ store, scope, held }: PricingListProps): ReactNode {
  const [query, setQuery] = useState<PricingListQuery>({ page: 1, search: '' });
  const deferred = useDeferredValue(query);
  const groups = useFeeGroups(scope, deferred);
  const rows = useRowActions(store, scope);
  usePageWithinTotal(groups.data?.totalItems, setQuery);
  return (
    <div className="grid gap-4" data-testid={PRICING_LIST_TEST_ID} data-store-id={store.id}>
      <Toolbar
        store={store}
        held={held}
        search={query.search}
        onSearch={(search) => {
          setQuery({ page: 1, search });
        }}
      />
      <ListBody groups={groups} searched={deferred.search.trim() !== ''} held={held} onAction={rows.onAction} />
      <ListPager
        {...PAGER_PROPS}
        page={query.page}
        total={groups.data?.totalItems ?? 0}
        onPage={(page) => {
          setQuery({ ...query, page });
        }}
      />
      <RowDialogs rows={rows} />
    </div>
  );
}
