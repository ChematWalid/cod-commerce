import { Section, type StoreScope, TapButton, useFormats } from '@cod/plugin-merchant-shell/shell-api';
import type { MissingCostsPage } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { EmptyState } from '@vendure/dashboard';
import { type ReactNode, useRef, useState } from 'react';
import { BUY_PRICES_PAGE_TEST_ID } from '../constants';
import { usePageStep } from '../hooks/use-page-step';
import { type SearchState, useBuyPricesSearch } from '../hooks/use-search-state';
import {
  buyPricesParamsOf,
  type BuyPricesSearch,
  daysAskedIn,
  EVERYTHING,
  type UnpricedItem,
  unpricedPackagingsOf,
  unpricedProductsOf,
} from '../model/buy-prices';
import { useMissingCosts } from '../queries';
import { BuyPricesList } from './buy-prices-list';
import { FillPriceDialog } from './fill-price-dialog';
import { LoadError, LoadingRows, Pages } from './list-states';

type State = SearchState<BuyPricesSearch>;

function DaysShown({ search, change }: State): ReactNode {
  const { i18n } = useLingui();
  const { day } = useFormats();
  const days = daysAskedIn(search);
  if (days === undefined) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm">{i18n._('inventory.unpriced-days', { from: day(days.from), to: day(days.to) })}</p>
      <TapButton
        variant="outline"
        onClick={() => {
          change(EVERYTHING);
        }}
      >
        {i18n._('inventory.unpriced-everything')}
      </TapButton>
    </div>
  );
}

function NothingUnpriced({ search }: Pick<State, 'search'>): ReactNode {
  const { i18n } = useLingui();
  const bodyId = daysAskedIn(search) === undefined ? 'inventory.no-unpriced-body' : 'inventory.no-unpriced-days-body';
  return <EmptyState title={i18n._('inventory.no-unpriced-title')} description={i18n._(bodyId)} />;
}

interface FoundProps {
  readonly page: MissingCostsPage;
  readonly list: Omit<Parameters<typeof BuyPricesList>[0], 'labelId' | 'rows'>;
  readonly pages: ReactNode;
}

function Found({ page: { items, packagings }, list, pages }: FoundProps): ReactNode {
  return (
    <>
      {packagings.length > 0 && (
        <Section titleId="inventory.packaging">
          <BuyPricesList {...list} labelId="inventory.packaging" rows={unpricedPackagingsOf(packagings)} />
        </Section>
      )}
      {items.length > 0 && (
        <Section titleId="inventory.unpriced-products">
          <BuyPricesList {...list} labelId="inventory.unpriced-products" rows={unpricedProductsOf(items)} />
          {pages}
        </Section>
      )}
    </>
  );
}

interface RowsProps extends State {
  readonly scope: StoreScope | null;
  readonly page: ReturnType<typeof useMissingCosts>;
  readonly onFill: (item: UnpricedItem) => void;
}

function Rows({ scope, page, search, change, onFill }: RowsProps): ReactNode {
  const step = usePageStep(page, { search, change });
  const retry = () => void page.refetch();
  if (page.isError && page.data === undefined) return <LoadError error={page.error} onRetry={retry} />;
  if (page.data === undefined || step === 'wait' || step === 'first-page') return <LoadingRows />;
  const isNothing = step === 'empty' && page.data.packagings.length === 0;
  return (
    <>
      {page.isError && <LoadError error={page.error} onRetry={retry} />}
      {isNothing ? (
        <NothingUnpriced search={search} />
      ) : (
        <Found
          page={page.data}
          list={{ openStoreId: scope?.storeId, isBusy: page.isPlaceholderData, onFill }}
          pages={<Pages pageInfo={page.data.pageInfo} isBusy={page.isFetching} onPage={change} />}
        />
      )}
    </>
  );
}

const rowsIn = ({ items, packagings }: MissingCostsPage): readonly UnpricedItem[] => [
  ...unpricedPackagingsOf(packagings),
  ...unpricedProductsOf(items),
];

export function BuyPricesScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const { i18n } = useLingui();
  const state = useBuyPricesSearch();
  const page = useMissingCosts(scope, buyPricesParamsOf(state.search));
  const list = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState<UnpricedItem | null>(null);
  const listed = page.data === undefined ? [] : rowsIn(page.data);
  return (
    <div data-testid={BUY_PRICES_PAGE_TEST_ID} className="@container grid grid-cols-1 gap-4">
      <p className="text-muted-foreground max-w-prose text-sm">{i18n._('inventory.buy-prices-hint')}</p>
      <DaysShown {...state} />
      <div ref={list} tabIndex={-1} aria-busy={page.isFetching} className="grid grid-cols-1 gap-6 outline-none">
        <Rows {...state} scope={scope} page={page} onFill={setOpened} />
      </div>
      {opened !== null && (
        <FillPriceDialog
          scope={scope}
          opened={opened}
          listed={listed.find(({ id }) => id === opened.id)}
          list={list}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
    </div>
  );
}
