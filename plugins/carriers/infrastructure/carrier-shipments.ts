import type { DeliveryType, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { unansweredDaysOf } from '../domain/silence';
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
  /** The merchant deleted the account: the carrier is not asked any more, nor heard. */
  readonly accountDeleted: boolean;
  /** Whole days from the first to the last call it left unanswered, with no answer in between; 0 while it answers. */
  readonly unansweredDays: number;
  readonly validation: boolean;
  readonly undispatch: boolean;
  readonly polling: boolean;
  /** The carrier prints the parcel's label; otherwise we render ours. */
  readonly ownLabel: boolean;
  /** Whether a word of this carrier says that the buyer kept only part of the parcel. */
  readsAsPartlyAccepted(rawStatus: string): boolean;
}

const NONE = {
  usesNetwork: false,
  manualStatus: false,
  validation: false,
  undispatch: false,
  polling: false,
  ownLabel: false,
};

/** Nothing is asked with a deleted account: its credentials are gone. */
const UNASKED = { validation: false, undispatch: false, polling: false };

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
    const { name, system, status, deletedAt } = account;
    const silence = {
      loginRefused: status === 'auth_failed',
      accountDeleted: deletedAt !== null,
      unansweredDays: unansweredDaysOf(account),
    };
    return { name, system, ...silence, ...this.offeredBy(system), ...(silence.accountDeleted ? UNASKED : {}) };
  }

  /**
   * Whether a parcel of the scope's account can be taken back in exchange for another (D5309): its courier does that,
   * and the account was not deleted since.
   */
  async takesExchanges(scope: TenantScope, accountId: string): Promise<boolean> {
    const account = await this.accounts.find(scope, accountId);
    return account !== null && this.adapters.find(account.system)?.capabilities.supportsExchange === true;
  }

  /** The fee of a parcel that comes back, a deleted account's included; null when the scope's account names none (D5106). */
  async returnFeeOf(scope: TenantScope, accountId: string, deliveryType: DeliveryType): Promise<number | null> {
    const account = await this.accounts.ofParcel(scope, accountId);
    if (account === null) return null;
    return deliveryType === 'home' ? account.returnFeeHome : account.returnFeeDesk;
  }

  /** A system without an adapter offers nothing. */
  private offeredBy(
    system: string,
  ): Omit<CarrierShipment, 'name' | 'system' | 'loginRefused' | 'accountDeleted' | 'unansweredDays'> {
    const adapter = this.adapters.find(system);
    const { usesNetwork, manualStatus, validation, undispatch, polling, ownLabel } = adapter?.capabilities ?? NONE;
    return {
      ...{ usesNetwork, manualStatus, validation, undispatch, polling, ownLabel },
      readsAsPartlyAccepted: (rawStatus) => adapter?.readsAsPartlyAccepted?.(rawStatus) ?? false,
    };
  }
}
