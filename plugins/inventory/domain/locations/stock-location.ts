import type { LocationDetails } from '@cod/shared';
import { LOCATIONS_PER_STORE_MAX } from '../constants';
import {
  LocationCannotBeDefaultError,
  LocationHoldsRestError,
  LocationHoldsStockError,
  LocationIsDefaultError,
  TooManyLocationsError,
} from './errors';

export interface StockLocation extends LocationDetails {
  readonly id: string;
  readonly holdsRest: boolean;
  readonly isDefault: boolean;
  readonly isOpen: boolean;
  readonly closedAt: Date | null;
}

export type LocationState = Omit<StockLocation, 'id'>;

export const addedLocation = (id: string, details: LocationDetails): StockLocation => ({
  id,
  ...details,
  holdsRest: false,
  isDefault: false,
  isOpen: true,
  closedAt: null,
});

export function assertRoomForAnother(existing: readonly StockLocation[]): void {
  if (existing.length >= LOCATIONS_PER_STORE_MAX) throw new TooManyLocationsError();
}

export function assertMayBeDefault({ isOpen, shipsFromHere }: StockLocation): void {
  if (!isOpen || !shipsFromHere) throw new LocationCannotBeDefaultError();
}

export function assertMayStopShipping({ isDefault }: StockLocation): void {
  if (isDefault) throw new LocationIsDefaultError();
}

export function assertMayClose({ holdsRest, isDefault }: StockLocation, holdsUnits: boolean): void {
  if (holdsRest) throw new LocationHoldsRestError();
  if (isDefault) throw new LocationIsDefaultError();
  if (holdsUnits) throw new LocationHoldsStockError();
}

export function unitsPerLocation(
  onHand: number,
  restLocationId: string,
  elsewhere: ReadonlyMap<string, number>,
): ReadonlyMap<string, number> {
  const unitsElsewhere = [...elsewhere.values()].reduce((sum, units) => sum + units, 0);
  return new Map([[restLocationId, onHand - unitsElsewhere], ...elsewhere]);
}
