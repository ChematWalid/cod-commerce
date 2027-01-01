import type { DispatchFailure } from '@cod/shared';
import { expect } from 'vitest';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import type { orderStockKit } from './order-stock-kit';
import type { stockApiKit } from './stock-api-kit';
import type { stockKit } from './stock-kit';

export interface PlacedStep {
  readonly reason: string;
  readonly quantity: number;
  readonly locationId: string | null;
  readonly closedLocationId: string | null;
}

interface BookedPlace {
  readonly locationId: string;
  readonly holdsRest: boolean;
  readonly moved: number;
  readonly taken: number;
}

export const LOCK_LEVEL_SQL = 'SELECT 1 FROM stock_level WHERE "productVariantId" = $1 FOR UPDATE';

const SIGNED_SUM = `COALESCE(sum(CASE direction WHEN 'in' THEN quantity WHEN 'out' THEN -quantity ELSE 0 END), 0)::int`;
const BESIDE_DISPATCHES = `bucket = 'shelf' AND reason NOT IN ('order_dispatched', 'dispatch_cancelled')`;
const BOOKED_PLACES_SQL = `
  SELECT location.id::text AS "locationId", location."holdsRest",
    (SELECT ${SIGNED_SUM} FROM inventory_movement
       WHERE "variantId" = $1 AND ${BESIDE_DISPATCHES} AND "locationId" = location.id) AS moved,
    (SELECT COALESCE(sum(place.units), 0)::int FROM movement_place place
       JOIN goods_move move ON move."businessId" = place."businessId" AND move."movementId" = place."movementId"
       WHERE move."variantId" = $1 AND place."locationId" = location.id) AS taken
  FROM inventory_location location WHERE location."storeId" = $2`;
const MOVED_NOWHERE_SQL = `
  SELECT ${SIGNED_SUM} AS units FROM inventory_movement
  WHERE "variantId" = $1 AND ${BESIDE_DISPATCHES} AND "locationId" IS NULL`;
const LEFT_WITHOUT_A_PLACE_SQL = `
  SELECT COALESCE(sum(move.units), 0)::int AS units FROM goods_move move
  WHERE move."variantId" = $1 AND move."isCounted" AND NOT EXISTS (
    SELECT 1 FROM movement_place place
    WHERE place."businessId" = move."businessId" AND place."movementId" = move."movementId")`;

interface Kits {
  readonly dispatching: ReturnType<typeof dispatchKit>;
  readonly kit: ReturnType<typeof orderStockKit>;
  readonly stock: ReturnType<typeof stockApiKit>;
  readonly inTransaction: ReturnType<typeof stockKit>['inTransaction'];
  readonly bookOf: () => LocationBook;
}

export const left = (locationId: string | null, quantity = 2): PlacedStep => ({
  ...{ reason: 'order_dispatched', quantity, locationId, closedLocationId: null },
});
export const back = (locationId: string | null, closedLocationId: string | null = null, quantity = 2): PlacedStep => ({
  ...{ reason: 'dispatch_cancelled', quantity, locationId, closedLocationId },
});

/** Dispatches through the real routes from named locations, and what each location holds afterwards. */
export function dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf }: Kits) {
  const { a, storeOf, sql } = kit;
  const put = new Map<string, Map<string, number>>();

  const move = async (variantId: string, locationId: string, units: number): Promise<void> => {
    await inTransaction(a(), (scope) =>
      bookOf().change({ scope, storeId: storeOf(a()).id }, variantId, locationId, units),
    );
    const ofVariant = put.get(variantId) ?? new Map<string, number>();
    put.set(variantId, ofVariant.set(locationId, (ofVariant.get(locationId) ?? 0) + units));
  };
  const depotWith = async (variantId: string, units: number): Promise<string> => {
    const locationId = await stock.located({ name: `Depot ${variantId}` });
    await move(variantId, locationId, units);
    return locationId;
  };

  const placesOf = async (variantId: string): Promise<Record<string, number>> => {
    const store = { scope: await dispatching.api().scopeOf(a()), storeId: storeOf(a()).id };
    return Object.fromEntries((await bookOf().atPlace(store, [variantId])).get(variantId) ?? []);
  };
  const defaultId = async (): Promise<string> => {
    const [row] = await sql<{ id: string }>(
      'SELECT id::text AS id FROM inventory_location WHERE "storeId" = $1 AND "isDefault"',
      [storeOf(a()).id],
    );
    return row?.id ?? '';
  };

  const asked = async (
    order: ConfirmedOrder,
    locationId?: string,
  ): Promise<{ parcelId: string; failures: readonly DispatchFailure[] }> => {
    const agentId = await accountOf();
    const at = locationId === undefined ? {} : { locationId };
    const { failures } = await dispatching.dispatch({ ids: [order.codOrderId], agentId, ...at });
    return { parcelId: dispatching.jobs[0]?.parcelId ?? '', failures };
  };
  let accountId = '';
  const accountOf = async (): Promise<string> => (accountId ||= await dispatching.account('finds'));
  const sent = async (order: ConfirmedOrder, locationId?: string): Promise<string> => {
    const { parcelId, failures } = await asked(order, locationId);
    expect(failures).toEqual([]);
    await dispatching.run(parcelId);
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    return parcelId;
  };

  const stepsOf = ({ codOrderId }: ConfirmedOrder): Promise<PlacedStep[]> =>
    sql<PlacedStep>(
      `SELECT reason, quantity, "locationId"::text AS "locationId", "closedLocationId"::text AS "closedLocationId"
         FROM inventory_movement WHERE "codOrderId" = $1 ORDER BY "recordedAt", id`,
      [codOrderId],
    );

  const expectPlacesToAddUp = async (variantId: string): Promise<void> => {
    const booked = await sql<BookedPlace>(BOOKED_PLACES_SQL, [variantId, storeOf(a()).id]);
    const [nowhere] = await sql<{ units: number }>(MOVED_NOWHERE_SQL, [variantId]);
    const [unplaced] = await sql<{ units: number }>(LEFT_WITHOUT_A_PLACE_SQL, [variantId]);
    const ofVariant = put.get(variantId) ?? new Map<string, number>();
    const putElsewhere = [...ofVariant.values()].reduce((sum, units) => sum + units, 0);
    const startOfRest = (nowhere?.units ?? 0) - (unplaced?.units ?? 0) - putElsewhere;
    const expected = booked.flatMap(({ locationId, holdsRest, moved, taken }) => {
      const units = (holdsRest ? startOfRest : (ofVariant.get(locationId) ?? 0)) + moved - taken;
      return holdsRest || units !== 0 ? [[locationId, units] as const] : [];
    });
    expect(await placesOf(variantId)).toEqual(Object.fromEntries(expected));
  };

  return { depotWith, move, placesOf, defaultId, asked, sent, accountOf, stepsOf, expectPlacesToAddUp };
}
