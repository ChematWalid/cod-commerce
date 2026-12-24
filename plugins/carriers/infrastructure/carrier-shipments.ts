import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { CarrierAccountRepository } from './carrier-account.repository';

/** How a parcel's carrier account is named, and what can be asked of it. Never a credential. */
export interface CarrierShipment {
  readonly name: string;
  readonly system: string;
  /** False: nothing is asked over the network, so a request settles an action itself (D5214). */
  readonly usesNetwork: boolean;
  readonly manualStatus: boolean;
  /** The carrier refuses the account's login: it answers nothing until the credentials are saved again. */
  readonly loginRefused: boolean;
  readonly validation: boolean;
  readonly undispatch: boolean;
  readonly polling: boolean;
  /** The carrier prints the parcel's label; otherwise we render ours. */
  readonly ownLabel: boolean;
}

const NONE = {
  usesNetwork: false,
  manualStatus: false,
  validation: false,
  undispatch: false,
  polling: false,
  ownLabel: false,
};

/** The account side of a parcel, for tracking's screens and rules (P5.S2). */
@Injectable()
export class CarrierShipments {
  constructor(
    private readonly accounts: CarrierAccountRepository,
    private readonly adapters: CarrierAdapterRegistry,
  ) {}

  /** The scope's account, a deleted one included (its parcels still move); null for an unknown or foreign id. */
  async of(scope: TenantScope, accountId: string): Promise<CarrierShipment | null> {
    const account = await this.accounts.ofParcel(scope, accountId);
    if (account === null) return null;
    const { name, system, status } = account;
    return { name, system, loginRefused: status === 'auth_failed', ...this.offeredBy(system) };
  }

  /**
   * Whether a parcel of the scope's account can be taken back in exchange for another (D5309): its courier does that,
   * and the account was not deleted since.
   */
  async takesExchanges(scope: TenantScope, accountId: string): Promise<boolean> {
    const account = await this.accounts.find(scope, accountId);
    return account !== null && this.adapters.find(account.system)?.capabilities.supportsExchange === true;
  }

  /** A system without an adapter offers nothing. */
  private offeredBy(system: string): Omit<CarrierShipment, 'name' | 'system' | 'loginRefused'> {
    const offered = this.adapters.find(system)?.capabilities;
    const { usesNetwork, manualStatus, validation, undispatch, polling, ownLabel } = offered ?? NONE;
    return { usesNetwork, manualStatus, validation, undispatch, polling, ownLabel };
  }
}
