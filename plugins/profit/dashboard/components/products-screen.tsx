import {
  ChoiceField,
  ListToolbar,
  Quiet,
  type StoreScope,
  SwitchRow,
  type UrlState,
  useUrlState,
} from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { withReportChange } from '../model/report-search';
import { isAnyProductIncomplete, listedProductsOf } from '../model/view-rows';
import { parseProductsSearch, productsParamsOf, type ProductsSearch, sortChosen, sortsFor } from '../model/view-search';
import { useProductProfits } from '../queries';
import { PagedList } from './list-states';
import { ProductsList } from './products-list';
import { type AskedRange, RangeScreen } from './range-screen';
import { SortChoice } from './sort-choice';
import { TiedToNoProduct } from './tied-to-no-product';
import { ViewNotes } from './view-notes';

type ProductsState = UrlState<ProductsSearch>;

function LosingChoice({ search, change }: ProductsState): ReactNode {
  const { i18n } = useLingui();
  return (
    <ChoiceField
      label={i18n._('profit.show')}
      anyLabel={i18n._('profit.all-products')}
      value={search.view}
      choices={[{ value: 'losing', label: i18n._('profit.losing') }]}
      onChange={(view) => {
        change({ view });
      }}
    />
  );
}

function SpreadChoice({ search, change }: ProductsState): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="max-w-xl">
      <SwitchRow
        label={i18n._('profit.spread')}
        hint={i18n._('profit.spread-note')}
        checked={search.spread === 'true'}
        onChange={(isOn) => {
          change({ spread: isOn ? 'true' : undefined });
        }}
      />
    </div>
  );
}

function ProductChoices({ showsProfit, ...state }: ProductsState & { readonly showsProfit: boolean }): ReactNode {
  const sight = { seesBuyPrices: showsProfit };
  return (
    <div className="grid grid-cols-1 gap-3">
      <ListToolbar>
        {showsProfit && <LosingChoice {...state} />}
        <SortChoice
          sorts={sortsFor(sight)}
          chosen={sortChosen(state.search, sight)}
          onChoose={(sort) => {
            state.change({ sort });
          }}
        />
      </ListToolbar>
      {showsProfit && <SpreadChoice {...state} />}
    </div>
  );
}

function Products({ search, change, scope, access, params }: AskedRange & ProductsState): ReactNode {
  const list = useProductProfits(scope, productsParamsOf(search, params, access));
  const pages = list.data?.pages ?? [];
  const tied = pages[0]?.tiedToNoProduct;
  const showsProfit = tied === undefined ? access.seesBuyPrices : tied.profit !== undefined;
  const isLosingOnly = showsProfit && search.view === 'losing';
  return (
    <>
      <ProductChoices search={search} change={change} showsProfit={showsProfit} />
      <ViewNotes
        access={access}
        params={params}
        showsProfit={showsProfit}
        isIncomplete={isAnyProductIncomplete(pages)}
      />
      <PagedList list={list} empty={<Quiet id={isLosingOnly ? 'profit.none-losing' : 'profit.no-products'} />}>
        {(rows) => <ProductsList rows={listedProductsOf(rows)} search={search} showsProfit={showsProfit} />}
      </PagedList>
      {tied !== undefined && <TiedToNoProduct tied={tied} isSpread={search.spread === 'true'} search={search} />}
    </>
  );
}

export function ProductsScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const state = useUrlState(parseProductsSearch, withReportChange);
  return (
    <RangeScreen {...state} scope={scope}>
      {(asked) => <Products {...asked} {...state} />}
    </RangeScreen>
  );
}
