import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { isCountReason, type StockCountView } from '@cod/shared';
import type { ManualReason } from '../model/adjust-form';
import { useStockCount } from '../queries';
import type { LocationPick } from './use-locations';

const NOTHING_ASKED: StockCountView = { questions: [], awaitingPickup: 0 };

interface CountPlace {
  readonly itemId: string;
  readonly reason: ManualReason;
  readonly places: Pick<LocationPick, 'location' | 'isUnready'>;
}

export function useCount(scope: StoreScope | null, { itemId, reason, places }: CountPlace) {
  const isCount = isCountReason(reason);
  const { location } = places;
  const at: Readonly<Record<string, string>> = location === undefined ? {} : { locationId: location.id };
  const found = useStockCount(scope, itemId, isCount && !places.isUnready ? at : null);
  return {
    isCount,
    view: found.data ?? NOTHING_ASKED,
    isReading: isCount && found.isFetching,
    isUnready: isCount && (found.data === undefined || found.isFetching || found.error !== null),
    error: found.error,
    readAgain: (): void => void found.refetch(),
  };
}

export type Count = ReturnType<typeof useCount>;
