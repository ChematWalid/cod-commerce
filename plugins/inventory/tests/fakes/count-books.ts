import { CountBasis, type CountBasisPorts } from '../../application/count-basis.service';
import type { ParcelOut } from '../../domain/locations/parcel-out';
import type { CountBooks } from '../../domain/ports/movement-recorder.port';

export const NOTHING_ASKED: CountBooks = {
  booked: (_scope, typed) => Promise.resolve(typed),
  keepAnswers: () => Promise.resolve(),
};

export interface RememberedParcel {
  readonly codOrderId: string;
  readonly outs: readonly ParcelOut[];
}

export const countBasisAmong = (
  ports: Omit<CountBasisPorts, 'origins'>,
  parcels: Map<string, RememberedParcel>,
): CountBasis =>
  new CountBasis({
    ...ports,
    origins: {
      lockedOutsOfOrders: (_scope, orderIds) =>
        Promise.resolve(
          new Map(
            [...parcels]
              .filter(([, { codOrderId }]) => orderIds.includes(codOrderId))
              .map(([id, { outs }]) => [id, outs]),
          ),
        ),
      setOuts: (_scope, parcelId, outs) => {
        const parcel = parcels.get(parcelId);
        if (parcel !== undefined) parcels.set(parcelId, { ...parcel, outs });
        return Promise.resolve();
      },
    },
  });
