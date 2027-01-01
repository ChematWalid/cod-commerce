import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type ProductVariant, TransactionalConnection } from '@vendure/core';
import { lineStockOf, type OrderedVariantFigures, type OrderLineStock } from '../domain/order-line-stock';
import { CodOrderEntity } from './cod-order.entity';
import { orderStockSql } from './order-stock.sql';
import { VariantStockRules } from './vendure/variant-stock-rules';

type StockRow = Omit<OrderedVariantFigures, 'codOrderId' | 'variantId'> &
  Pick<ProductVariant, 'useGlobalOutOfStockThreshold' | 'outOfStockThreshold'> & {
    readonly codOrderId: string;
    readonly variantId: number;
  };

export const ORDER_STOCK_SQL = orderStockSql({ businessId: '$1', among: 'own.id = ANY($2::bigint[])' });

/** The counted products open orders still have to send, and whether they are short; it locks nothing and checks no permission. */
@Injectable()
export class OrderStockReader {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly rules: VariantStockRules,
  ) {}

  async of(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly OrderLineStock[]> {
    if (codOrderIds.length === 0) return [];
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('The stock of an order is read within a request or a job');
    const rows = await this.connection
      .getRepository(ctx, CodOrderEntity)
      .query<StockRow[]>(ORDER_STOCK_SQL, [scope.businessId, codOrderIds]);
    const lines: OrderLineStock[] = [];
    for (const row of rows) {
      const threshold = await this.rules.outOfStockThresholdOf(ctx, row);
      lines.push(lineStockOf({ ...row, variantId: String(row.variantId) }, threshold));
    }
    return lines;
  }
}
