import { ordersHeldByDoubtSql } from '@cod/plugin-carriers';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { FulfillmentLine, TransactionalConnection } from '@vendure/core';
import type { UnitsInDoubt, UnitsInDoubtReads } from '../domain/ports/units-in-doubt.port';
import { contextOf } from './scope-context';

const UNITS_IN_DOUBT_SQL = `
  SELECT line."productVariantId"::text AS "variantId", o.id::text AS "codOrderId", o."orderNumber",
    sum(sent.quantity)::int AS units
  FROM cod_order o
  JOIN order_line line ON line."orderId" = o."orderId"
  JOIN order_line_reference sent ON sent."orderLineId" = line.id
  JOIN fulfillment f ON f.id = sent."fulfillmentId" AND f.state = 'Pending'
  WHERE o."businessId" = $1 AND o."storeId" = ANY($2::bigint[]) AND line."productVariantId" = ANY($3::int[])
    AND o.id IN (${ordersHeldByDoubtSql('$1')})
  GROUP BY line."productVariantId", o.id, o."orderNumber"
  ORDER BY o.id`;

@Injectable()
export class UnitsInDoubtQuery implements UnitsInDoubtReads {
  constructor(private readonly connection: TransactionalConnection) {}

  ofVariants(
    scope: TenantScope,
    storeIds: readonly string[],
    variantIds: readonly string[],
  ): Promise<readonly UnitsInDoubt[]> {
    return this.connection
      .getRepository(contextOf(scope), FulfillmentLine)
      .query<UnitsInDoubt[]>(UNITS_IN_DOUBT_SQL, [scope.businessId, storeIds, variantIds]);
  }
}
