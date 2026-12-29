import type { TrackingListPage, TrackingRow } from '@cod/shared';
import { PAYOUT_LABEL_IDS } from './statuses';
import type { TrackingSearch } from './tracking-search';

export const payoutLabelIdOf = ({ payoutState }: Pick<TrackingRow, 'payoutState'>): string | null =>
  payoutState ? PAYOUT_LABEL_IDS[payoutState] : null;

/** A payout filter already on stays offered, so a saved link that was refused can be cleared. */
export const offersPayoutFilter = (
  page: Pick<TrackingListPage, 'showsPayout'> | undefined,
  search: Pick<TrackingSearch, 'payout'>,
): boolean => page?.showsPayout === true || search.payout !== undefined;
