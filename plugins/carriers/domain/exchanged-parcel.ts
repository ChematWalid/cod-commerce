import type { CarrierAdapter, ParcelRef } from '@cod/shared';
import { isDeliveredParcel, type ParcelRecord } from './parcel';
import type { DispatchOrderFacts } from './ports/dispatch-orders.port';

/** Who would carry an exchange. */
export interface ExchangeCarrier {
  readonly accountId: string;
  readonly adapter: CarrierAdapter | undefined;
}

/**
 * The delivered parcel an exchange gives back, among its original's `parcels`; null when it must not leave (D5310): only
 * the account that delivered the original can take it back, if its carrier does exchanges, and only the original's
 * latest exchange may. Asked before the dispatch and again when the parcel is sent.
 */
export function exchangedParcelOf(
  { originalId, isCurrent }: NonNullable<DispatchOrderFacts['exchange']>,
  parcels: readonly ParcelRecord[],
  { accountId, adapter }: ExchangeCarrier,
): ParcelRef | null {
  const delivered = parcels.find((parcel) => parcel.codOrderId === originalId && isDeliveredParcel(parcel));
  if (delivered === undefined || delivered.trackingNumber === null) return null;
  const canTakeBack = delivered.carrierAccountId === accountId && adapter?.capabilities.supportsExchange === true;
  if (!isCurrent || !canTakeBack) return null;
  const { reference, trackingNumber, carrierParcelId } = delivered;
  return { reference, trackingNumber, carrierParcelId };
}

/** Whether an order is an exchange that `carrier` cannot carry; never for an ordinary order. */
export const isExchangeBlocked = (
  exchange: DispatchOrderFacts['exchange'],
  parcels: readonly ParcelRecord[],
  carrier: ExchangeCarrier,
): boolean => exchange !== null && exchangedParcelOf(exchange, parcels, carrier) === null;
