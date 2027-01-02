import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService } from '@vendure/core';
import type { StockActors } from '../domain/ports/stock-actors.port';
import { contextOf } from './scope-context';

const NO_RELATIONS: never[] = [];

@Injectable()
export class VendureStockActors implements StockActors {
  constructor(private readonly administrators: AdministratorService) {}

  async idIn(scope: TenantScope): Promise<number | null> {
    const ctx = contextOf(scope);
    if (ctx.activeUserId === undefined) return null;
    const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId, NO_RELATIONS);
    return administrator === undefined ? null : (administrator.id as number);
  }
}
