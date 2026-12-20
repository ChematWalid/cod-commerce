import { Inject, Injectable } from '@nestjs/common';
import type { BanCapability, BanCapabilityRegistrar } from '../../domain/ports/order-detail.port';
import { ORDER_OPS_METER, type OrderOpsMeter, type StandingsSurface } from '../../domain/ports/order-ops-meter.port';

/**
 * The injection token of the ban capability registrar (D4306). customers (P4.S7's block dialog, #525)
 * injects it and registers one capability on bootstrap; it never imports order-ops'
 * internals. Nest has no multi-providers, so the registrar holds it.
 */
export const BAN_CAPABILITY_REGISTRAR = Symbol('BAN_CAPABILITY_REGISTRAR');

/**
 * The registered ban capability, or no standing for any phone until one registers (the Ban button stays hidden). A
 * failing capability is counted and answers as none, so the list and the page still load, without a standing or a
 * Ban button (fails closed).
 */
@Injectable()
export class BanCapabilities implements BanCapability, BanCapabilityRegistrar {
  private capability: BanCapability | undefined;

  constructor(@Inject(ORDER_OPS_METER) private readonly meter: OrderOpsMeter) {}

  register(capability: BanCapability): void {
    if (this.capability !== undefined) throw new Error('A ban capability is already registered');
    this.capability = capability;
  }

  /** `surface` labels the failure counter: the page by default, the list names itself. */
  async standingsOf(
    scope: Parameters<BanCapability['standingsOf']>[0],
    phones: readonly string[],
    surface: StandingsSurface = 'detail',
  ): ReturnType<BanCapability['standingsOf']> {
    try {
      return (await this.capability?.standingsOf(scope, phones)) ?? new Map();
    } catch (error: unknown) {
      this.meter.standingsFailed(surface, error instanceof Error ? error.constructor.name : typeof error);
      return new Map();
    }
  }
}
