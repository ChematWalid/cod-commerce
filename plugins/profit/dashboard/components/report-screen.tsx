import {
  MoneyMapSlot,
  Quiet,
  type StoreScope,
  useHeldPermissionsAnswer,
  useUrlState,
} from '@cod/plugin-merchant-shell/shell-api';
import { BUSINESS_TIME_ZONE, dayOf, type Pnl } from '@cod/shared';
import { type ReactNode, useState } from 'react';
import { type ReportAccess, reportAccessOf } from '../model/access';
import { parseReportSearch, type ReportParams, reportParamsOf, withReportChange } from '../model/report-search';
import { useReport } from '../queries';
import { ChangedSince } from './changed-since';
import { DayByDay } from './day-by-day';
import { Loaded } from './list-states';
import { MissingFromProfit } from './missing-from-profit';
import { NetProfit } from './net-profit';
import { ReportChoices } from './report-choices';
import { ReportTiles } from './report-tiles';
import { Waterfall } from './waterfall';

const todayHere = (): string => dayOf(new Date(), BUSINESS_TIME_ZONE);

interface ReportProps {
  readonly scope: StoreScope | null;
  readonly access: ReportAccess;
  readonly params: ReportParams;
}

function ReportBody({ report, ...asked }: ReportProps & { readonly report: Pnl }): ReactNode {
  return (
    <>
      <div className="grid grid-cols-1 gap-2">
        <NetProfit report={report} />
        <ChangedSince {...asked} report={report} />
      </div>
      <ReportTiles report={report} />
      {report.missingCount > 0 && <MissingFromProfit {...asked} />}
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
  const [today] = useState(todayHere);
  const state = useUrlState(parseReportSearch, withReportChange);
  const permissions = useHeldPermissionsAnswer(scope);
  const params = reportParamsOf(state.search, today);
  return (
    <>
      <ReportChoices {...state} today={today} />
      {params === null ? (
        <Quiet id="profit.days-invalid" />
      ) : (
        <Loaded answer={permissions}>
          {(held) => (
            <Report key={JSON.stringify(params)} scope={scope} access={reportAccessOf(held)} params={params} />
          )}
        </Loaded>
      )}
      <MoneyMapSlot scope={scope} />
    </>
  );
}
