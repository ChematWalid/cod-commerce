import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { LocationView } from '@cod/shared';
import { STOCK_KEYS } from '../constants';
import { choicesAmong } from '../model/locations';
import { useLocations } from '../queries';

const NONE: readonly LocationView[] = [];

export function useLocationChoices(scope: StoreScope | null, held: ReadonlySet<string>): readonly LocationView[] {
  const found = useLocations(scope, held.has(STOCK_KEYS.viewLocations));
  return choicesAmong(found.data?.locations ?? NONE);
}
