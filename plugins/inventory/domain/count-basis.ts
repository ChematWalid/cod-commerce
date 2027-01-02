import { CountRefusedError } from './errors';
import { unitsIn } from './locations/placed-units';
import { shelfChangeOf } from './movement';
import { changeBy, type Movement } from './movement-types';
import type { OpenShipment, PackedParcel } from './open-shipment';

export interface ShipmentAnswer {
  readonly shipmentId: string;
  readonly isCounted: boolean;
}

export interface CountedShipment {
  readonly codOrderId: string;
  readonly units: number;
  readonly isCounted: boolean;
}

export type AskedShipment = OpenShipment & { readonly codOrderId: string; readonly parcel: PackedParcel };

export const canBeAsked = (shipment: OpenShipment): shipment is AskedShipment =>
  shipment.codOrderId !== null && shipment.parcel !== null;

export function answeredBy(
  asked: readonly AskedShipment[],
  answers: readonly ShipmentAnswer[],
): readonly CountedShipment[] {
  const isCountedById = new Map(answers.map(({ shipmentId, isCounted }) => [shipmentId, isCounted]));
  const offTheBooks = new Set(asked.map(({ fulfilmentId }) => fulfilmentId));
  if (!answers.every(({ shipmentId }) => offTheBooks.has(shipmentId))) throw new CountRefusedError('changed');
  return asked.map(({ fulfilmentId, codOrderId, units }) => {
    const isCounted = isCountedById.get(fulfilmentId);
    if (isCounted === undefined) throw new CountRefusedError('unanswered');
    return { codOrderId, units, isCounted };
  });
}

export const bookedWithout = <Typed extends Movement>(typed: Typed, shipments: readonly CountedShipment[]): Typed => ({
  ...typed,
  ...changeBy(shelfChangeOf(typed) - unitsIn(shipments.filter(({ isCounted }) => isCounted))),
});
