import { Quiet, type StoreScope, type UrlState, useHeldPermissionsAnswer } from '@cod/plugin-merchant-shell/shell-api';
import { BUSINESS_TIME_ZONE, dayOf } from '@cod/shared';
import { type ReactNode, useState } from 'react';
import { type ReportAccess, reportAccessOf } from '../model/access';
import { type ReportParams, reportParamsOf, type ReportSearch } from '../model/report-search';
import { Loaded } from './list-states';
import { ReportChoices } from './report-choices';

const todayHere = (): string => dayOf(new Date(), BUSINESS_TIME_ZONE);

export interface AskedRange {
  readonly scope: StoreScope | null;
  readonly access: ReportAccess;
  readonly params: ReportParams;
}

interface RangeScreenProps extends UrlState<ReportSearch> {
  readonly scope: StoreScope | null;
  readonly children: (asked: AskedRange) => ReactNode;
}

export function RangeScreen({ scope, children, ...state }: RangeScreenProps): ReactNode {
  const [today] = useState(todayHere);
  const permissions = useHeldPermissionsAnswer(scope);
  const params = reportParamsOf(state.search, today);
  return (
    <>
      <ReportChoices {...state} scope={scope} today={today} />
      {params === null ? (
        <Quiet id="profit.days-invalid" />
      ) : (
        <Loaded answer={permissions}>{(held) => children({ scope, params, access: reportAccessOf(held) })}</Loaded>
      )}
    </>
  );
}
