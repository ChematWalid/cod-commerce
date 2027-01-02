import { FigureTile, Money, SignedMoney } from '@cod/plugin-merchant-shell/shell-api';
import type { PerDelivered, Pnl, Rate } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { PROFIT_TILES_TEST_ID } from '../constants';
import { PER_DELIVERED_IDS } from '../model/report-view';
import { Percent, PROFIT_OR_LOSS } from './flow';

function ProfitPerDelivered({ per }: { readonly per: PerDelivered }): ReactNode {
  const { i18n } = useLingui();
  const note = per.state === 'incomplete' ? i18n._('profit.incomplete-note') : undefined;
  return (
    <FigureTile labelId="profit.per-delivered" note={note}>
      {per.state === 'known' ? (
        <SignedMoney amount={per.amount} words={PROFIT_OR_LOSS} />
      ) : (
        i18n._(PER_DELIVERED_IDS[per.state])
      )}
    </FigureTile>
  );
}

interface RateTileProps {
  readonly labelId: string;
  readonly countId: string;
  readonly noneId: string;
  readonly rate: Rate | null;
}

function RateTile({ labelId, countId, noneId, rate }: RateTileProps): ReactNode {
  const { i18n } = useLingui();
  if (rate === null) return <FigureTile labelId={labelId}>{i18n._(noneId)}</FigureTile>;
  return (
    <FigureTile labelId={labelId} note={i18n._(countId, { count: rate.count, of: rate.of })}>
      <Percent percent={rate.percent} />
    </FigureTile>
  );
}

export function ReportTiles({ report }: { readonly report: Pnl }): ReactNode {
  const { i18n } = useLingui();
  const { perDelivered, adCostPerDelivered, deliveryRate, confirmationRate } = report;
  return (
    <dl data-testid={PROFIT_TILES_TEST_ID} className="grid grid-cols-2 gap-2 @xl:gap-3 @4xl:grid-cols-4">
      <ProfitPerDelivered per={perDelivered} />
      <FigureTile labelId="profit.ads-per-delivered">
        {adCostPerDelivered === null ? i18n._('profit.none-delivered') : <Money amount={adCostPerDelivered} />}
      </FigureTile>
      <RateTile
        labelId="profit.delivery-rate"
        countId="profit.delivered-of"
        noneId="profit.none-finished"
        rate={deliveryRate}
      />
      <RateTile
        labelId="profit.confirmation-rate"
        countId="profit.confirmed-of"
        noneId="profit.none-placed"
        rate={confirmationRate}
      />
    </dl>
  );
}
