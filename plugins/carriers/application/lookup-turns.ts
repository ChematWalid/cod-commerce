import type { TenantScope } from '@cod/shared';
import { LOOKUPS_UNANSWERED_MAX, LOOKUPS_UNANSWERED_WINDOW_MS } from '../domain/constants';
import type { ParcelRecord } from '../domain/parcel';
import type { CarrierAccountStore } from '../domain/ports/account-store.port';
import type { ParcelStore } from '../domain/ports/dispatch-job.port';
import type { ScopedTransactions } from '../domain/ports/scoped-transactions.port';
import type { UnconfirmedParcels } from '../domain/ports/takeover.port';

export interface LookupTurnPorts {
  readonly transactions: ScopedTransactions;
  readonly parcels: Pick<ParcelStore, 'lock' | 'update'>;
  readonly unconfirmed: Pick<UnconfirmedParcels, 'lookupsUnansweredSince'>;
  readonly accounts: Pick<CarrierAccountStore, 'lock'>;
  readonly now: () => Date;
}

type Seen = Pick<ParcelRecord, 'id' | 'carrierAccountId' | 'lookupAt'>;

const isAskedSince = (now: Seen, seen: Seen): boolean => now.lookupAt?.getTime() !== seen.lookupAt?.getTime();

export class LookupTurns {
  constructor(private readonly ports: LookupTurnPorts) {}

  take(scope: TenantScope, seen: Seen): Promise<boolean> {
    const { transactions, parcels, unconfirmed, accounts } = this.ports;
    return transactions.run(scope, async (tx) => {
      const parcel = await parcels.lock(tx, seen.id);
      if (parcel?.state !== 'failed' || isAskedSince(parcel, seen)) return false;
      await accounts.lock(tx, seen.carrierAccountId);
      const at = this.ports.now();
      const since = new Date(at.getTime() - LOOKUPS_UNANSWERED_WINDOW_MS);
      const unanswered = await unconfirmed.lookupsUnansweredSince(tx, seen.carrierAccountId, since);
      if (unanswered >= LOOKUPS_UNANSWERED_MAX) return false;
      await parcels.update(tx, seen.id, { lookupAt: at });
      return true;
    });
  }

  giveBack(scope: TenantScope, { id, lookupAt }: Seen): Promise<void> {
    return this.ports.parcels.update(scope, id, { lookupAt });
  }
}
