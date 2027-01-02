import { type Column, NameText, RowList, SignedMoney } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { PRODUCT_ROW_TEST_ID } from '../constants';
import type { ReportSearch } from '../model/report-search';
import { knownProductOf, type ListedProduct, PAGE_IDS } from '../model/view-rows';
import { linkTo } from '../model/view-search';
import { BELOW_ZERO } from './flow';
import { GoTo } from './go-to';
import { DeliveredShare, PerDeliveredText, ProfitAmount } from './row-figures';

function ProductName({ name }: Pick<ListedProduct, 'name'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="font-medium">
      {name === null ? i18n._('profit.unknown-product') : <NameText>{name}</NameText>}
    </span>
  );
}

const SOLD: readonly [Column<ListedProduct>, ...Column<ListedProduct>[]] = [
  { labelId: 'profit.col-product', cell: ({ name }) => <ProductName name={name} /> },
  { labelId: 'profit.delivery-rate', cell: ({ deliveryRate }) => <DeliveredShare rate={deliveryRate} /> },
  {
    ...{ labelId: 'profit.group-collected', isEnd: true },
    cell: ({ collected }) => <SignedMoney amount={collected} words={BELOW_ZERO} />,
  },
];

const EARNED: readonly Column<ListedProduct>[] = [
  {
    ...{ labelId: 'profit.per-delivered', isEnd: true },
    cell: ({ perDelivered }) => perDelivered !== undefined && <PerDeliveredText per={perDelivered} />,
  },
  {
    ...{ labelId: 'profit.col-profit', isEnd: true },
    cell: ({ profit, incomplete }) =>
      profit !== undefined && <ProfitAmount amount={profit} isIncomplete={incomplete} />,
  },
];

function PagesOf({ row, search }: { readonly row: ListedProduct; readonly search: ReportSearch }): ReactNode {
  const product = knownProductOf(row);
  if (product === undefined) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {(['wilayas', 'ads'] as const).map((page) => (
        <GoTo key={page} labelId={PAGE_IDS[page]} of={product.name} place={linkTo(page, search, product.id)} />
      ))}
    </div>
  );
}

interface ProductsListProps {
  readonly rows: readonly ListedProduct[];
  readonly search: ReportSearch;
  readonly showsProfit: boolean;
}

export function ProductsList({ rows, search, showsProfit }: ProductsListProps): ReactNode {
  return (
    <RowList
      labelId="profit.products-title"
      testId={PRODUCT_ROW_TEST_ID}
      rows={rows}
      columns={showsProfit ? [...SOLD, ...EARNED] : SOLD}
      actions={(row) => <PagesOf row={row} search={search} />}
    />
  );
}
