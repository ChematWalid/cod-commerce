import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { LocationView } from '@cod/shared';
import { STOCK_KEYS } from '../constants';
import { useState } from 'react';
import { choicesAmong, chosenAmong, filterableAmong } from '../model/locations';
import { useLocations } from '../queries';

const NONE: readonly LocationView[] = [];

export function useLocationFilter(scope: StoreScope | null, held: ReadonlySet<string>): readonly LocationView[] {
  const found = useLocations(scope, held.has(STOCK_KEYS.viewLocations));
  return filterableAmong(found.data?.locations ?? NONE);
}

export function useLocationPick(scope: StoreScope | null, held: ReadonlySet<string>, locationOf = chosenAmong) {
  const found = useLocations(scope, held.has(STOCK_KEYS.viewLocations));
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const choices = choicesAmong(found.data?.locations ?? NONE);
  return {
    choices,
    location: locationOf(choices, picked),
    pick: (locationId: string): void => {
      setPicked(locationId);
    },
    isUnready: found.data === undefined && (found.isLoading || found.error !== null),
    error: found.data === undefined ? found.error : null,
    retry: (): void => void found.refetch(),
  };
}

export type LocationPick = ReturnType<typeof useLocationPick>;
