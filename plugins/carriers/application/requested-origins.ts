import { type DispatchRequest, ORDER_CARRIER_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import { OrderCarrierRefusalError } from '../domain/errors';
import type { ParcelRecord } from '../domain/parcel';
import type { DispatchOrigins, LocationSight, OrderOrigin } from '../domain/ports/dispatch-origins.port';
import type { StockOrder } from '../domain/ports/stock-availability.port';
import type { UnitsAsSent } from '../domain/ports/doubt.port';
import { holdingUnitsOf } from '../domain/unanswered';

export type PlannedOrigin = OrderOrigin | { readonly kind: 'locationInDoubt' };

export interface PlannedOrigins {
  readonly origins: ReadonlyMap<string, PlannedOrigin>;
  readonly heldFulfilments: ReadonlyMap<string, string>;
}

interface OriginsAsked {
  readonly orders: readonly StockOrder[];
  readonly request: Pick<DispatchRequest, 'locationId'>;
  readonly sight: LocationSight;
}

async function requestedOrigins(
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

interface InDoubtPorts {
  readonly origins: Pick<DispatchOrigins, 'resolve' | 'originOf' | 'openAt'>;
  readonly units: Pick<UnitsAsSent, 'stillHeld'>;
}

async function holderOf(
  { units }: InDoubtPorts,
  scope: TenantScope,
  ofOrder: readonly ParcelRecord[],
): Promise<(ParcelRecord & { readonly fulfilmentId: string }) | undefined> {
  for (const parcel of holdingUnitsOf(ofOrder)) {
    const { codOrderId, storeId, fulfilmentId } = parcel;
    if (fulfilmentId === null) continue;
    if (await units.stillHeld(scope, { codOrderId, storeId, fulfilmentId })) return { ...parcel, fulfilmentId };
  }
  return undefined;
}

async function defaultOf(
  origins: InDoubtPorts['origins'],
  scope: TenantScope,
  storeId: string,
): Promise<string | undefined> {
  const open = (await origins.openAt(scope, [storeId])).get(storeId);
  return open?.find(({ isDefault }) => isDefault)?.id;
}

async function originInDoubt(
  { origins }: InDoubtPorts,
  scope: TenantScope,
  parcel: ParcelRecord,
  locationId: string | undefined,
): Promise<PlannedOrigin | null> {
  const originId = await origins.originOf(scope, parcel);
  const isAnother =
    locationId !== undefined && locationId !== (originId ?? (await defaultOf(origins, scope, parcel.storeId)));
  if (isAnother) return { kind: 'locationInDoubt' };
  return originId === null ? null : { kind: 'from', originId };
}

/** @throws {OrderCarrierRefusalError} for a named location the caller may not see, or that serves none of the orders. */
export async function plannedOrigins(
  ports: InDoubtPorts,
  scope: TenantScope,
  { parcelsOf, ...asked }: OriginsAsked & { readonly parcelsOf: ReadonlyMap<string, readonly ParcelRecord[]> },
): Promise<PlannedOrigins> {
  const planned = new Map<string, PlannedOrigin>(await requestedOrigins(ports.origins, scope, asked));
  const heldFulfilments = new Map<string, string>();
  for (const orderId of planned.keys()) {
    const holder = await holderOf(ports, scope, parcelsOf.get(orderId) ?? []);
    if (holder === undefined) continue;
    heldFulfilments.set(orderId, holder.fulfilmentId);
    const origin = await originInDoubt(ports, scope, holder, asked.request.locationId);
    if (origin === null) planned.delete(orderId);
    else planned.set(orderId, origin);
  }
  return { origins: planned, heldFulfilments };
}
