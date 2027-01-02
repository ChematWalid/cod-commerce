import { NameText, type StoreScope, type UrlState, useUrlState } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';
import { useFocusKeptAfter } from '../hooks/keep-focus';
import { type ReportSearch, withReportChange } from '../model/report-search';
import { PAGE_IDS } from '../model/view-rows';
import { linkTo, parseProductSearch, type ProductPage, type ProductSearch } from '../model/view-search';
import { ChooseProduct } from './choose-product';
import { GoTo } from './go-to';
import { type AskedRange, RangeScreen } from './range-screen';

const OTHER_PAGE: Readonly<Record<ProductPage, ProductPage>> = { wilayas: 'ads', ads: 'wilayas' };

export interface AskedProduct extends AskedRange, UrlState<ProductSearch> {
  readonly product: string;
}

interface LinksProps {
  readonly page: ProductPage;
  readonly search: ReportSearch;
  readonly product: string;
}

function ProductLinks({ page, search, product }: LinksProps): ReactNode {
  const other = OTHER_PAGE[page];
  return (
    <div className="flex flex-wrap gap-2">
      <GoTo labelId="profit.choose-another" place={linkTo(page, search)} />
      <GoTo labelId={PAGE_IDS[other]} place={linkTo(other, search, product)} />
    </div>
  );
}

export function ProductHeading({ name }: { readonly name: string }): ReactNode {
  return (
    <h2 className="text-lg font-semibold">
      <NameText>{name}</NameText>
    </h2>
  );
}

interface ProductScreenProps {
  readonly scope: StoreScope | null;
  readonly page: ProductPage;
  readonly elementId: string;
  readonly children: (asked: AskedProduct) => ReactNode;
}

export function ProductScreen({ scope, page, elementId, children }: ProductScreenProps): ReactNode {
  const state = useUrlState(parseProductSearch, withReportChange);
  const { search } = state;
  const { product } = search;
  useFocusKeptAfter(product, elementId);
  return (
    <RangeScreen {...state} scope={scope}>
      {(asked) =>
        product === undefined ? (
          <ChooseProduct {...asked} page={page} search={search} />
        ) : (
          <>
            <ProductLinks page={page} search={search} product={product} />
            {children({ ...asked, ...state, product })}
          </>
        )
      }
    </RangeScreen>
  );
}
