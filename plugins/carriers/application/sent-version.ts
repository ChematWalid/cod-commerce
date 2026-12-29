import type { TenantScope } from '@cod/shared';
import { OUTDATED_DETAIL } from '../domain/constants';
import type { ParcelRecord } from '../domain/parcel';
import { hashOf } from '../domain/parcel-input';
import type { CarrierAccountStore } from '../domain/ports/account-store.port';
import type { DispatchOrders } from '../domain/ports/dispatch-orders.port';
import type { CarrierAdapterRegistry } from './adapter-registry';
import { type InputPorts, inputOf } from './parcel-answer';

export interface SentVersionPorts extends InputPorts {
  readonly accounts: Pick<CarrierAccountStore, 'find'>;
  readonly orders: Pick<DispatchOrders, 'findForDispatch'>;
  readonly adapters: Pick<CarrierAdapterRegistry, 'find'>;
}

export class SentVersion {
  constructor(private readonly ports: SentVersionPorts) {}

  async isOutdated(scope: TenantScope, parcel: ParcelRecord): Promise<boolean> {
    const { storeId, codOrderId, carrierAccountId, reference, inputHash, reasonDetail } = parcel;
    if (reasonDetail === OUTDATED_DETAIL) return true;
    const account = await this.ports.accounts.find(scope, carrierAccountId);
    const [order] = await this.ports.orders.findForDispatch(scope, [storeId], [codOrderId]);
    if (account === null || order === undefined) return true;
    const adapter = this.ports.adapters.find(account.system);
    const input = await inputOf(this.ports, scope, { reference, order, account, adapter, asSent: true });
    return input === null || hashOf(input) !== inputHash;
  }
}
