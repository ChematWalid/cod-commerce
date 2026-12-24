import type { ParcelCheckNoticeProps, OrderParcelNoticeProps } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Alert, AlertDescription } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { useOrderParcel } from '../dispatch-queries';
import { CHECK_MESSAGE_IDS } from '../model/dispatch-messages';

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

/** The order page's notice; the shipment card says when the parcel cannot be read. */
export function OrderParcelNotice({ scope, orderId }: OrderParcelNoticeProps): ReactNode {
  const { data } = useOrderParcel(scope, orderId);
  return <ParcelCheckNotice check={data?.parcel?.check ?? null} />;
}
