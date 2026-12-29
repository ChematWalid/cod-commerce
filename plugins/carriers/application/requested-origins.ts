import { type DispatchRequest, ORDER_CARRIER_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import { OrderCarrierRefusalError } from '../domain/errors';
import type { ParcelRecord } from '../domain/parcel';
import type { DispatchOrigins, LocationSight, OrderOrigin } from '../domain/ports/dispatch-origins.port';
import type { StockOrder } from '../domain/ports/stock-availability.port';
import type { UnitsAsSent } from '../domain/ports/doubt.port';
import { holdingUnitsOf } from '../domain/unanswered';

export interface OriginsAsked {
  readonly orders: readonly StockOrder[];
  readonly request: Pick<DispatchRequest, 'locationId'>;
  readonly sight: LocationSight;
}

/** @throws {OrderCarrierRefusalError} for a named location the caller may not see, or that serves none of the orders. */
export async function requestedOrigins(
  origins: Pick<DispatchOrigins, 'resolve'>,
  scope: TenantScope,
  { orders, request: { locationId }, sight }: OriginsAsked,
): Promise<ReadonlyMap<string, OrderOrigin>> {
  if (orders.length === 0) return new Map();
  const isHidden = orders.some(({ storeId }) => !sight.locations.has(storeId));
  if (locationId !== undefined && isHidden) throw new OrderCarrierRefusalError(C.LOCATION_FORBIDDEN);
  const found = await origins.resolve(scope, orders, locationId);
  if (found === 'unknownLocation') throw new OrderCarrierRefusalError(C.LOCATION_NOT_FOUND);
  if (found === 'locationUnavailable') throw new OrderCarrierRefusalError(C.LOCATION_UNAVAILABLE);
  return found;
}

export interface InDoubtPorts {
  readonly origins: Pick<DispatchOrigins, 'originOf'>;
  readonly units: UnitsAsSent;
}

async function holderOf(
  { units }: InDoubtPorts,
  scope: TenantScope,
  ofOrder: readonly ParcelRecord[],
): Promise<ParcelRecord | undefined> {
  for (const parcel of holdingUnitsOf(ofOrder)) {
    const { codOrderId, storeId, fulfilmentId } = parcel;
    if (fulfilmentId === null) continue;
    if (await units.stillHeld(scope, { codOrderId, storeId, fulfilmentId })) return parcel;
  }
  return undefined;
}

export async function withUnitsInDoubt(
  ports: InDoubtPorts,
  scope: TenantScope,
  found: ReadonlyMap<string, OrderOrigin>,
  parcelsOf: ReadonlyMap<string, readonly ParcelRecord[]>,
): Promise<ReadonlyMap<string, OrderOrigin>> {
  const kept = new Map(found);
  for (const orderId of found.keys()) {
    const holder = await holderOf(ports, scope, parcelsOf.get(orderId) ?? []);
    if (holder === undefined) continue;
    const originId = await ports.origins.originOf(scope, holder.id);
    if (originId === null) kept.delete(orderId);
    else kept.set(orderId, { kind: 'from', originId });
  }
  return kept;
}
