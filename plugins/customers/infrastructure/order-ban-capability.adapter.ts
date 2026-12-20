import { BAN_CAPABILITY_REGISTRAR, type BanCapability, type BanCapabilityRegistrar } from '@cod/plugin-order-ops';
import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { CUSTOMER_CALLERS, type CustomerCallersPort } from '../application/ports/customer-callers.port';
import { OrderStandings } from '../application/order-standings.service';

/**
 * The customers' answer to order-ops' `BAN_CAPABILITY_REGISTRAR` (D4306, D4707, #525), registered on bootstrap: the
 * order list and page show a buyer's ban, and the page offers the Ban button that opens the block dialog, as this
 * caller may (the request the scope carries). order-ops holds no ban rule.
 */
@Injectable()
export class OrderBanCapability implements BanCapability, OnApplicationBootstrap {
  constructor(
    @Inject(CUSTOMER_CALLERS) private readonly callers: CustomerCallersPort,
    private readonly standings: OrderStandings,
    @Inject(BAN_CAPABILITY_REGISTRAR) private readonly registrar: BanCapabilityRegistrar,
  ) {}

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  async standingsOf(scope: TenantScope, phones: readonly string[]): ReturnType<BanCapability['standingsOf']> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A customers scope carries no request context');
    const caller = await this.callers.of(ctx);
    // The scope is the request's own business: a caller of another business must never be answered.
    if (caller.scope.businessId !== scope.businessId) throw new Error('A standings scope names another business');
    return this.standings.of(caller, phones);
  }
}
