import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { CarrierAccountRepository } from './carrier-account.repository';

/** How a parcel's carrier account is named, and what can be asked of it. Never a credential. */
export interface CarrierShipment {
  readonly name: string;
  readonly system: string;
  readonly manualStatus: boolean;
  readonly validation: boolean;
  readonly undispatch: boolean;
  readonly polling: boolean;
}

const NONE = { manualStatus: false, validation: false, undispatch: false, polling: false };

/** The account side of a parcel, for tracking's screens and rules (P5.S2). */
@Injectable()
export class CarrierShipments {
  constructor(
    private readonly accounts: CarrierAccountRepository,
    private readonly adapters: CarrierAdapterRegistry,
  ) {}

  /** The scope's account, a deleted one included (its parcels still move); null for an unknown or foreign id. */
  async of(scope: TenantScope, accountId: string): Promise<CarrierShipment | null> {
    const account = await this.accounts.named(scope, accountId);
    if (account === null) return null;
    return { name: account.name, system: account.system, ...this.offeredBy(account.system) };
  }

  /** A system without an adapter offers nothing. */
  private offeredBy(system: string): Omit<CarrierShipment, 'name' | 'system'> {
    const offered = this.adapters.find(system)?.capabilities;
    const { manualStatus, validation, undispatch, polling } = offered ?? NONE;
    return { manualStatus, validation, undispatch, polling };
  }
}
