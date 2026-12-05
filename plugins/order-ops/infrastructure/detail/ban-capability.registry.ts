import { Injectable } from '@nestjs/common';
import type { BanCapability, BanCapabilityRegistrar } from '../../domain/ports/order-detail.port';

/**
 * The injection token of the ban capability registrar (D4306). P4.S7 (block dialog) or P4.S5 (`/orders/ban`),
 * whichever lands last, injects it and registers one capability in `onModuleInit`; it never imports order-ops'
 * internals. Nest has no multi-providers, so the registrar holds it.
 */
export const BAN_CAPABILITY_REGISTRAR = Symbol('BAN_CAPABILITY_REGISTRAR');

/** The registered ban capability, or false for every store until one registers (the Ban button stays hidden). */
@Injectable()
export class BanCapabilities implements BanCapability, BanCapabilityRegistrar {
  private capability: BanCapability | undefined;

  register(capability: BanCapability): void {
    if (this.capability !== undefined) throw new Error('A ban capability is already registered');
    this.capability = capability;
  }

  canBan(...args: Parameters<BanCapability['canBan']>): Promise<boolean> {
    return this.capability?.canBan(...args) ?? Promise.resolve(false);
  }
}
