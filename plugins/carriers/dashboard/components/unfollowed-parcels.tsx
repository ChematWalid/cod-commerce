import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';
import { UNFOLLOWED_TEST_ID } from '../constants';
import { useParcelDoubts } from '../dispatch-queries';
import { unfollowedOf } from '../model/parcel-doubt';
import { DoubtText } from './parcel-doubts';
import { LoadError } from './states';

interface UnfollowedParcelsProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
}

export function UnfollowedParcels({ scope, orderId }: UnfollowedParcelsProps): ReactNode {
  const doubts = useParcelDoubts(scope, orderId, true);
  if (doubts.data === undefined) {
    return doubts.isError ? <LoadError error={doubts.error} onRetry={() => void doubts.refetch()} /> : null;
  }
  return unfollowedOf(doubts.data).map((doubt) => (
    <div key={doubt.parcelId} data-testid={UNFOLLOWED_TEST_ID} className="grid gap-1 text-sm">
      <DoubtText doubt={doubt} canSettle />
    </div>
  ));
}
