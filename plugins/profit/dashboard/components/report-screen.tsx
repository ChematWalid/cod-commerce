import { MoneyMapSlot, type StoreScope, useUrlState } from '@cod/plugin-merchant-shell/shell-api';
import type { Pnl } from '@cod/shared';
import type { ReactNode } from 'react';
import { parseReportSearch, type ReportSearch, withReportChange } from '../model/report-search';
import { linkTo } from '../model/view-search';
import { useReport } from '../queries';
import { ChangedSince } from './changed-since';
import { DayByDay } from './day-by-day';
import { GoTo } from './go-to';
import { Loaded } from './list-states';
import { MissingFromProfit } from './missing-from-profit';
import { NetProfit } from './net-profit';
import { type AskedRange, RangeScreen } from './range-screen';
import { ReportTiles } from './report-tiles';
import { Waterfall } from './waterfall';

interface ReportProps extends AskedRange {
  readonly search: ReportSearch;
}

function ReportBody({ report, search, ...asked }: ReportProps & { readonly report: Pnl }): ReactNode {
  return (
    <>
      <div className="grid grid-cols-1 gap-2">
        <NetProfit report={report} />
        <ChangedSince {...asked} report={report} />
      </div>
      <ReportTiles report={report} />
      <div>
        <GoTo labelId="profit.see-products" place={linkTo('products', search)} />
      </div>
      {report.missingCount > 0 && <MissingFromProfit {...asked} items={report.missing} />}
      <Waterfall report={report} />
      <DayByDay series={report.series} />
    </>
  );
}

function Report(props: ReportProps): ReactNode {
  const answer = useReport(props.scope, props.params);
  return <Loaded answer={answer}>{(report) => <ReportBody {...props} report={report} />}</Loaded>;
}

export function ReportScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const state = useUrlState(parseReportSearch, withReportChange);
  return (
    <>
      <RangeScreen {...state} scope={scope}>
        {(asked) => <Report key={JSON.stringify(asked.params)} {...asked} search={state.search} />}
      </RangeScreen>
      <MoneyMapSlot scope={scope} />
    </>
  );
}
