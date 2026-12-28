import { type DispatchRequest, ORDER_CARRIER_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import { OrderCarrierRefusalError } from '../domain/errors';
import type { DispatchOrigins, LocationSight, OrderOrigin } from '../domain/ports/dispatch-origins.port';
import type { StockOrder } from '../domain/ports/stock-availability.port';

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
