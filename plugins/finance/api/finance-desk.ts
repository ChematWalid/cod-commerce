import type { ThrottledMember } from '@cod/plugin-rate-limit';
import { RequestTenantScope, TenantTransaction, tenantOf } from '@cod/plugin-tenancy';
import { isLockConflict, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { FinanceConflictError } from '../domain/errors';
import type { FinanceCaller } from '../domain/finance-caller';

const NO_RELATIONS: never[] = [];

export const scopeOf = (ctx: RequestContext): TenantScope => new RequestTenantScope(ctx, tenantOf(ctx).businessId);

export const memberOf = (ctx: RequestContext): ThrottledMember => ({
  businessId: tenantOf(ctx).businessId,
  userId: String(ctx.activeUserId),
});

@Injectable()
export class FinanceDesk {
  constructor(
    private readonly transactions: TenantTransaction,
    private readonly administrators: AdministratorService,
  ) {}

  async run<T>(ctx: RequestContext, work: (caller: FinanceCaller) => Promise<T>): Promise<T> {
    const { businessId } = tenantOf(ctx);
    try {
      return await this.transactions.run(ctx, { businessId }, async (txCtx) =>
        work({ scope: new RequestTenantScope(txCtx, businessId), actorId: await this.actorIdOf(txCtx) }),
      );
    } catch (error: unknown) {
      if (!isLockConflict(error)) throw error;
      throw new FinanceConflictError();
    }
  }

  read<T>(ctx: RequestContext, work: (scope: TenantScope) => Promise<T>): Promise<T> {
    const { businessId } = tenantOf(ctx);
    return this.transactions.snapshot(ctx, { businessId }, (txCtx) => work(new RequestTenantScope(txCtx, businessId)));
  }

  private async actorIdOf(ctx: RequestContext): Promise<number | undefined> {
    if (ctx.activeUserId === undefined) return undefined;
    const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId, NO_RELATIONS);
    return administrator?.id as number | undefined;
  }
}
