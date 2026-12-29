import type { StockRowProblem } from '@cod/shared';
import { SheetLocationForbiddenError, SheetLocationMissingError } from '../../domain/errors';
import type { StockLocation } from '../../domain/locations/stock-location';
import type { StockCaller, StockPlaces } from '../../domain/ports/stock-desk.port';
import type { SheetRow } from '../../domain/sheet-rows';
import type { SheetRights } from '../../domain/sheet-verdict';
import { LOCATIONS_TO_CHOOSE_MIN } from '../../domain/constants';

export type LocationOfRow = (
  row: SheetRow,
) => { readonly location?: StockLocation } | { readonly problem: StockRowProblem };

const sameName = (one: string, other: string): boolean => one.trim().toLowerCase() === other.trim().toLowerCase();

export async function locationsOfRows(
  places: Pick<StockPlaces, 'openLocations'>,
  caller: StockCaller,
  rows: readonly SheetRow[],
  { namesLocations = false }: SheetRights,
): Promise<LocationOfRow> {
  const hasColumn = rows.some(({ location }) => location !== undefined);
  if (hasColumn && !namesLocations) throw new SheetLocationForbiddenError();
  if (!namesLocations) return () => ({});
  const open = await places.openLocations(caller);
  if (!hasColumn && open.length >= LOCATIONS_TO_CHOOSE_MIN) throw new SheetLocationMissingError();
  return ({ location }) => (location === undefined ? {} : named(open, location));
}

function named(open: readonly StockLocation[], cell: string): ReturnType<LocationOfRow> {
  const byId = open.find(({ id }) => id === cell);
  if (byId !== undefined) return { location: byId };
  const [location, ...others] = open.filter(({ name }) => sameName(name, cell));
  if (location === undefined) return { problem: 'location-not-found' };
  return others.length === 0 ? { location } : { problem: 'location-ambiguous' };
}
