import type { TenantScope } from '@cod/shared';
import { saidPartlyAccepted, saysPartlyAccepted, type WordReader } from '../domain/partly-accepted';
import type { TrackedParcel } from '../domain/ports/apply-parcel-event.port';
import type { HeardOfParcel, ParcelEnds } from '../domain/ports/parcel-ends.port';

export interface PartialWordsPorts {
  readonly history: Pick<HeardOfParcel, 'wordsOf'>;
  readonly ends: Pick<ParcelEnds, 'lastCorrectedAt'>;
}

export type AskedParcel = Pick<TrackedParcel, 'id' | 'rawStatus'> & { readonly carrier: WordReader | null };

export class PartialWords {
  constructor(private readonly ports: PartialWordsPorts) {}

  async among(scope: TenantScope, parcels: readonly AskedParcel[]): Promise<ReadonlySet<string>> {
    if (parcels.length === 0) return new Set();
    const ids = parcels.map(({ id }) => id);
    const words = await this.ports.history.wordsOf(scope, ids);
    const correctedAt = await this.ports.ends.lastCorrectedAt(scope, ids);
    const isPartial = ({ id, rawStatus, carrier }: AskedParcel): boolean => {
      if (saysPartlyAccepted(carrier, rawStatus)) return true;
      const own = words.filter(({ parcelId }) => parcelId === id);
      return saidPartlyAccepted(carrier, own, correctedAt.get(id) ?? null);
    };
    return new Set(parcels.filter(isPartial).map(({ id }) => id));
  }

  async saidOf(scope: TenantScope, parcel: AskedParcel): Promise<boolean> {
    return (await this.among(scope, [parcel])).has(parcel.id);
  }
}
