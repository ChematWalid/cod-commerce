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

  /** What is at each location is what was put there less what movements took from it, and all of them add up. */
  const expectPlacesToAddUp = async (variantId: string): Promise<void> => {
    const taken = await sql<{ locationId: string; units: number; holdsRest: boolean }>(
      `SELECT place."locationId"::text AS "locationId", sum(place.units)::int AS units, location."holdsRest"
         FROM movement_place place
         JOIN goods_move move ON move."businessId" = place."businessId" AND move."movementId" = place."movementId"
         JOIN inventory_location location ON location.id = place."locationId"
         WHERE move."variantId" = $1 GROUP BY place."locationId", location."holdsRest"`,
      [variantId],
    );
    const places = await placesOf(variantId);
    const total = Object.values(places).reduce((sum, units) => sum + units, 0);
    expect(total).toBe((await kit.levelOf(variantId)).onHand);
    for (const [locationId, units] of put.get(variantId) ?? []) {
      const gone = taken.find((row) => row.locationId === locationId && !row.holdsRest)?.units ?? 0;
      expect(places[locationId] ?? 0, `units at ${locationId}`).toBe(units - gone);
    }
  };

  return { depotWith, move, placesOf, defaultId, asked, sent, accountOf, stepsOf, expectPlacesToAddUp };
}
