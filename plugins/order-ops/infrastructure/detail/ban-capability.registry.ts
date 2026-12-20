import { Injectable } from '@nestjs/common';
import type { BanCapability, BanCapabilityRegistrar } from '../../domain/ports/order-detail.port';

/**
 * The injection token of the ban capability registrar (D4306). customers (P4.S7's block dialog, #525)
 * injects it and registers one capability on bootstrap; it never imports order-ops'
 * internals. Nest has no multi-providers, so the registrar holds it.
 */
export const BAN_CAPABILITY_REGISTRAR = Symbol('BAN_CAPABILITY_REGISTRAR');

/** The registered ban capability, or no standing for any phone until one registers (the Ban button stays hidden). */
@Injectable()
export class BanCapabilities implements BanCapability, BanCapabilityRegistrar {
  private capability: BanCapability | undefined;

  register(capability: BanCapability): void {
    if (this.capability !== undefined) throw new Error('A ban capability is already registered');
    this.capability = capability;
  }

  standingsOf(...args: Parameters<BanCapability['standingsOf']>): ReturnType<BanCapability['standingsOf']> {
    return this.capability?.standingsOf(...args) ?? Promise.resolve(new Map());
  }
}
