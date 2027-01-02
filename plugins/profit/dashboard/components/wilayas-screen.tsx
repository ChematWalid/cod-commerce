import {
  type Column,
  ListToolbar,
  Quiet,
  RowList,
  SignedMoney,
  type StoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
import { wilayaNameOf, type WilayaProfitsView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { WILAYA_ROW_TEST_ID, WILAYAS_PAGE } from '../constants';
import type { ReportAccess } from '../model/access';
import { isAnyPartIncomplete, type ListedWilaya, listedWilayasOf } from '../model/view-rows';
import { sortChosen, sortsFor, wilayasParamsOf } from '../model/view-search';
import { useWilayaProfits } from '../queries';
import { BELOW_ZERO } from './flow';
import { Loaded } from './list-states';
import { type AskedProduct, ProductHeading, ProductScreen } from './product-screen';
import { DeliveredShare, PerDeliveredText, ProfitAmount } from './row-figures';
import { SortChoice } from './sort-choice';
import { ViewNotes } from './view-notes';
import { WithoutOrder } from './without-order';

function WilayaName({ code }: { readonly code: string }): ReactNode {
  const { i18n } = useLingui();
  return <bdi className="font-medium">{wilayaNameOf(code, i18n.locale)}</bdi>;
}

const SOLD: readonly [Column<ListedWilaya>, ...Column<ListedWilaya>[]] = [
  { labelId: 'profit.col-wilaya', cell: ({ wilayaCode }) => <WilayaName code={wilayaCode} /> },
  { labelId: 'profit.delivery-rate', cell: ({ deliveryRate }) => <DeliveredShare rate={deliveryRate} /> },
  {
    ...{ labelId: 'profit.group-collected', isEnd: true },
    cell: ({ collected }) => <SignedMoney amount={collected} words={BELOW_ZERO} />,
  },
];

const EARNED: readonly Column<ListedWilaya>[] = [
  {
    ...{ labelId: 'profit.per-delivered-before-ads', isEnd: true },
    cell: ({ perDelivered }) => perDelivered !== undefined && <PerDeliveredText per={perDelivered} />,
  },
  {
    ...{ labelId: 'profit.before-ads', isEnd: true },
    cell: ({ profitBeforeAds, incomplete }) =>
      profitBeforeAds !== undefined && <ProfitAmount amount={profitBeforeAds} isIncomplete={incomplete} />,
  },
];

interface WilayasViewProps {
  readonly view: WilayaProfitsView;
  readonly access: ReportAccess;
}

function WilayasView({ view, access }: WilayasViewProps): ReactNode {
  const { productName, rows, withoutOrder } = view;
  const showsProfit = withoutOrder !== undefined;
  return (
    <>
      <ProductHeading name={productName} />
      <ViewNotes access={access} showsProfit={showsProfit} isIncomplete={isAnyPartIncomplete(view)} />
      {rows.length === 0 ? (
        <Quiet id="profit.no-wilayas" />
      ) : (
        <RowList
          labelId="profit.wilayas-title"
          testId={WILAYA_ROW_TEST_ID}
          rows={listedWilayasOf(rows)}
          columns={showsProfit ? [...SOLD, ...EARNED] : SOLD}
        />
      )}
      <WithoutOrder without={withoutOrder} noteId="profit.without-order-before-ads" />
    </>
  );
}

function Wilayas({ scope, access, params, product, search, change }: AskedProduct): ReactNode {
  const answer = useWilayaProfits(scope, product, wilayasParamsOf(search, params, access));
  const isTold = answer.data === undefined ? access.seesBuyPrices : answer.data.withoutOrder !== undefined;
  const sight = { seesBuyPrices: isTold };
  return (
    <>
      <ListToolbar>
        <SortChoice
          sorts={sortsFor(sight)}
          chosen={sortChosen(search, sight)}
          onChoose={(sort) => {
            change({ sort });
          }}
        />
      </ListToolbar>
      <Loaded answer={answer}>{(view) => <WilayasView view={view} access={access} />}</Loaded>
    </>
  );
}

export function WilayasScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  return (
    <ProductScreen scope={scope} page="wilayas" elementId={WILAYAS_PAGE.elementId}>
      {(asked) => <Wilayas {...asked} />}
    </ProductScreen>
  );
}
