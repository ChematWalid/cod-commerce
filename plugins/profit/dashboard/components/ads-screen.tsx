import {
  type Column,
  CountText,
  FigureTile,
  LtrRun,
  Money,
  NameText,
  Quiet,
  RowList,
  SignedMoney,
  type StoreScope,
  useFormats,
} from '@cod/plugin-merchant-shell/shell-api';
import type { AdProfitsView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { AD_ROW_TEST_ID, ADS_PAGE, BREAK_EVEN_TEST_ID } from '../constants';
import { isAnyPartIncomplete, type ListedAd, listedAdsOf } from '../model/view-rows';
import { useAdProfits } from '../queries';
import { BELOW_ZERO } from './flow';
import { Loaded } from './list-states';
import { type AskedProduct, ProductHeading, ProductScreen } from './product-screen';
import { DeliveredShare, ProfitAmount } from './row-figures';
import { ViewNotes } from './view-notes';
import { WithoutOrder } from './without-order';

function AdName({ ad: { adId, campaign } }: { readonly ad: ListedAd }): ReactNode {
  const { i18n } = useLingui();
  if (adId === null) return <span className="font-medium">{i18n._('profit.not-from-an-ad')}</span>;
  return (
    <span className="grid justify-items-start gap-1">
      <span className="font-medium [overflow-wrap:anywhere]">
        <LtrRun>{adId}</LtrRun>
      </span>
      {campaign !== null && (
        <span className="text-muted-foreground text-sm">
          <NameText>{campaign}</NameText>
        </span>
      )}
    </span>
  );
}

function AdCost({ ad: { adId, adCost, costPerOrder } }: { readonly ad: ListedAd }): ReactNode {
  const { i18n } = useLingui();
  const { money } = useFormats();
  if (adId === null || adCost === undefined) return null;
  if (adCost === null) return i18n._('profit.no-spend');
  const perOrder =
    typeof costPerOrder === 'number'
      ? i18n._('profit.cost-per-order', { amount: money(costPerOrder) })
      : i18n._('profit.none-placed');
  return (
    <span className="inline-grid gap-1">
      <Money amount={adCost} />
      <span className="text-muted-foreground text-xs">{perOrder}</span>
    </span>
  );
}

const SOLD: readonly [Column<ListedAd>, ...Column<ListedAd>[]] = [
  { labelId: 'profit.col-ad', cell: (ad) => <AdName ad={ad} /> },
  { labelId: 'profit.col-orders', isEnd: true, cell: ({ orders }) => <CountText count={orders} /> },
  { labelId: 'profit.delivery-rate', cell: ({ deliveryRate }) => <DeliveredShare rate={deliveryRate} /> },
  {
    ...{ labelId: 'profit.group-collected', isEnd: true },
    cell: ({ collected }) => <SignedMoney amount={collected} words={BELOW_ZERO} />,
  },
];

const EARNED: readonly Column<ListedAd>[] = [
  { labelId: 'profit.col-ad-cost', isEnd: true, cell: (ad) => <AdCost ad={ad} /> },
  {
    ...{ labelId: 'profit.after-ads', isEnd: true },
    cell: ({ profitAfterAds, incomplete }) =>
      profitAfterAds !== undefined && <ProfitAmount amount={profitAfterAds} isIncomplete={incomplete} />,
  },
];

function BreakEven({ amount }: { readonly amount: number | null }): ReactNode {
  const { i18n } = useLingui();
  return (
    <dl data-testid={BREAK_EVEN_TEST_ID} className="grid max-w-xl grid-cols-1">
      <FigureTile labelId="profit.break-even" note={i18n._('profit.break-even-note')}>
        {amount === null ? i18n._('profit.none-placed') : <Money amount={amount} />}
      </FigureTile>
    </dl>
  );
}

interface AdsViewProps extends Pick<AskedProduct, 'access' | 'params'> {
  readonly view: AdProfitsView;
}

function AdsView({ view, ...asked }: AdsViewProps): ReactNode {
  const { i18n } = useLingui();
  const { productName, rows, unlisted, breakEven, withoutOrder } = view;
  const showsProfit = breakEven !== undefined;
  return (
    <>
      <ProductHeading name={productName} />
      {showsProfit && <BreakEven amount={breakEven} />}
      <ViewNotes {...asked} showsProfit={showsProfit} isIncomplete={isAnyPartIncomplete(view)} />
      {rows.length === 0 ? (
        <Quiet id="profit.no-ads" />
      ) : (
        <RowList
          labelId="profit.ads-title"
          testId={AD_ROW_TEST_ID}
          rows={listedAdsOf(rows)}
          columns={showsProfit ? [...SOLD, ...EARNED] : SOLD}
        />
      )}
      {unlisted > 0 && (
        <p className="text-muted-foreground text-sm">{i18n._('profit.ads-unlisted', { count: unlisted })}</p>
      )}
      <WithoutOrder without={withoutOrder} noteId="profit.without-order-note" />
    </>
  );
}

function Ads({ scope, access, params, product }: AskedProduct): ReactNode {
  const answer = useAdProfits(scope, product, params);
  return <Loaded answer={answer}>{(view) => <AdsView view={view} access={access} params={params} />}</Loaded>;
}

export function AdsScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  return (
    <ProductScreen scope={scope} page="ads" elementId={ADS_PAGE.elementId}>
      {(asked) => <Ads {...asked} />}
    </ProductScreen>
  );
}
