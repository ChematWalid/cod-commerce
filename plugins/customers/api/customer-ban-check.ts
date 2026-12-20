import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { CustomerBlockService } from '../application/customer-block.service';
import { CustomerCallers } from './customer-callers';

/**
 * The order page's ban capability (D4306, D4707), registered on order-ops by the plugin module: true where the
 * request's caller may block the order's buyer, by the block dialog's own rule (D4704).
 */
@Injectable()
export class CustomerBanCheck {
  constructor(
    private readonly callers: CustomerCallers,
    @Inject(CustomerBlockService) private readonly blocks: CustomerBlockService,
  ) {}

  /** False for a scope made outside a request: no session, no authority. */
  async canBan(scope: TenantScope, storeId: string): Promise<boolean> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) return false;
    return this.blocks.mayBlockIn(await this.callers.of(ctx), storeId);
  }
}
