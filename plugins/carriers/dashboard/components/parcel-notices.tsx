import {
  type OrderParcelNoticeProps,
  type ParcelCheckNoticeProps,
  useHeldPermissions,
} from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Alert, AlertDescription } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { DISPATCH_KEY, SETTLE_DOUBT_KEY } from '../constants';
import { useOrderParcel, useParcelDoubts } from '../dispatch-queries';
import { CHECK_MESSAGE_IDS } from '../model/dispatch-messages';
import { ParcelDoubts } from './parcel-doubts';
import { LoadError } from './states';

/** What a member must check on a parcel taken over; nothing for any other parcel (issue 662). */
export function ParcelCheckNotice({ check }: ParcelCheckNoticeProps): ReactNode {
  const { i18n } = useLingui();
  if (check === null) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{i18n._(CHECK_MESSAGE_IDS[check])}</AlertDescription>
    </Alert>
  );
}

export function OrderParcelNotice(props: OrderParcelNoticeProps): ReactNode {
  const { scope, orderId } = props;
  const held = useHeldPermissions(scope);
  const canDispatch = held.has(DISPATCH_KEY);
  const canSettle = held.has(SETTLE_DOUBT_KEY);
  const parcel = useOrderParcel(scope, orderId, canDispatch);
  const alone = useParcelDoubts(scope, orderId, canSettle && !canDispatch);
  if (alone.isError) return <LoadError error={alone.error} onRetry={() => void alone.refetch()} />;
  const doubts = canDispatch ? parcel.data?.doubts : alone.data;
  return (
    <div className="grid gap-3 empty:hidden">
      <ParcelCheckNotice check={parcel.data?.parcel?.check ?? null} />
      <ParcelDoubts {...props} doubts={doubts ?? []} canSettle={canSettle} />
    </div>
  );
}
