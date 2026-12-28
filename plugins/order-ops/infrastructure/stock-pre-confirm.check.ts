import { OrderStockReader } from '@cod/plugin-order-intake';
import { RequestTenantScope, TenantTransaction } from '@cod/plugin-tenancy';
import {
  type PermissionKey,
  STOCK_CHECK_ID,
  STOCK_WARNINGS,
  type TenantScope,
  vendurePermissionName,
} from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Permission, RequestContext } from '@vendure/core';
import type { ActionOrder } from '../domain/ports/order-actions.port';
import type { PreConfirmResult } from '../domain/pre-confirm';
import { CatalogueVariantNames } from './detail/variant-names.adapter';
import { type OrderPreConfirmCheck, PreConfirmChecks } from './pre-confirm-checks';

const STOCK_WARNINGS_KEY: PermissionKey = 'orders.stock-warnings.view';

@Injectable()
export class StockPreConfirmCheck implements OrderPreConfirmCheck, OnModuleInit {
  readonly id = STOCK_CHECK_ID;
  readonly warningIfItFails = STOCK_WARNINGS.NOT_CHECKED;

  constructor(
    private readonly checks: PreConfirmChecks,
    private readonly transactions: TenantTransaction,
    private readonly stock: OrderStockReader,
    private readonly names: CatalogueVariantNames,
  ) {}

  onModuleInit(): void {
    this.checks.register(this);
  }

  async check(onStore: RequestContext, { businessId }: TenantScope, order: ActionOrder): Promise<PreConfirmResult> {
    if (!onStore.userHasPermissions([vendurePermissionName(STOCK_WARNINGS_KEY) as unknown as Permission])) {
      return { kind: 'ok' };
    }
    return this.transactions.run(onStore, { businessId }, (savepoint) =>
      this.warningOf(new RequestTenantScope(savepoint, businessId), order),
    );
  }

  private async warningOf(scope: TenantScope, { id, storeId }: ActionOrder): Promise<PreConfirmResult> {
    const short = (await this.stock.of(scope, [id])).filter(({ isShort }) => isShort);
    if (short.length === 0) return { kind: 'ok' };
    const names = await this.names.namesOf(
      scope,
      storeId,
      short.map(({ variantId }) => variantId),
    );
    const sellsOn = short.every(({ sellsWhenOut }) => sellsWhenOut);
    return {
      kind: 'warn',
      message: sellsOn ? STOCK_WARNINGS.SHORT_BUT_SELLS_ON : STOCK_WARNINGS.SHORT,
      lines: [...names.values()].map(({ name }) => name),
    };
  }
}
