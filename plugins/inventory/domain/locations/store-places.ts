import { LocationNotFoundError } from './errors';
import type { StockLocation } from './stock-location';

export interface StorePlaces {
  readonly restId: string;
  readonly defaultId: string;
  /** The location itself while it is open, else the default. */
  readonly openOrDefault: (locationId: string | null) => string;
}

export function storePlacesOf(locations: readonly StockLocation[]): StorePlaces {
  const restId = locations.find(({ holdsRest }) => holdsRest)?.id;
  const defaultId = locations.find(({ isDefault }) => isDefault)?.id;
  if (restId === undefined || defaultId === undefined) throw new LocationNotFoundError();
  const open = new Set(locations.filter(({ isOpen }) => isOpen).map(({ id }) => id));
  const openOrDefault = (locationId: string | null): string =>
    locationId !== null && open.has(locationId) ? locationId : defaultId;
  return { restId, defaultId, openOrDefault };
}
