import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type {
  CostGap,
  CostReach,
  FilledCosts,
  MissingPackagingCost,
  MissingPackagingCosts,
} from '../../domain/ports/order-costs.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { fillShelfSql } from '../missing-costs/fill-shelf.sql';
import { MISSING_COUNT } from '../missing-costs/gap-count.sql';
import {
  FILL_USES_SQL,
  freePackagingInReportSql,
  UNPRICED_PACKAGING_SQL,
} from '../missing-costs/unpriced-packaging.sql';
import { contextOf } from '../scope-context';
import { PackagingUseEntity } from './packaging-use.entity';

const FREE_SQL = freePackagingInReportSql({
  business: '$1::bigint',
  from: '$3::timestamptz',
  before: '$4::timestamptz',
});

const listSql = (isOfReport: boolean): string => `
  WITH gap AS MATERIALIZED (${UNPRICED_PACKAGING_SQL})${isOfReport ? `, free AS MATERIALIZED (${FREE_SQL})` : ''}
  SELECT packaging."storeId"::text AS "storeId", packaging.id::text AS "packagingId", packaging.name,
    COUNT(DISTINCT gap."codOrderId")::int AS orders, SUM(gap."lostUnits")::int AS "lostUnits", ${MISSING_COUNT} AS missing,
    packaging."unitPrice" AS price
  FROM gap
  JOIN packaging ON packaging."businessId" = $1 AND packaging."storeId" = gap."storeId"
    AND packaging.id = gap."packagingId"
  ${isOfReport ? 'WHERE gap."packagingId" IN (SELECT free."packagingId" FROM free)' : ''}
  GROUP BY packaging."storeId", packaging.id, packaging.name, packaging."unitPrice"
  ORDER BY packaging.id DESC`;

const FIND_SQL = `
  SELECT packaging.name, ${MISSING_COUNT} AS missing
  FROM packaging
  LEFT JOIN (${UNPRICED_PACKAGING_SQL}) gap ON gap."packagingId" = packaging.id
  WHERE packaging."businessId" = $1 AND packaging."storeId" = ANY($2::bigint[]) AND packaging.id = $3
  GROUP BY packaging.id, packaging.name`;

@Injectable()
export class PackagingCostsRepository implements MissingPackagingCosts {
  constructor(private readonly connection: TransactionalConnection) {}

  all(scope: TenantScope, { storeIds, from, before }: CostReach): Promise<readonly MissingPackagingCost[]> {
    const days = from === undefined ? [] : [from, before];
    return this.run(scope, listSql(from !== undefined), [[...storeIds], ...days]);
  }

  async find({ scope, storeId }: StoreScope, packagingId: string): Promise<CostGap | null> {
    const [gap = null] = await this.run<CostGap>(scope, FIND_SQL, [[storeId], packagingId]);
    return gap;
  }

  async fill({ scope, storeId }: StoreScope, { id, unitCost, filledAt }: FilledCosts): Promise<void> {
    for (const statement of [FILL_USES_SQL, fillShelfSql('packagingId')]) {
      await this.run(scope, statement, [storeId, id, unitCost, filledAt]);
    }
  }

  private run<Row>(scope: TenantScope, statement: string, parameters: readonly unknown[]): Promise<readonly Row[]> {
    return this.connection
      .getRepository(contextOf(scope), PackagingUseEntity)
      .query<readonly Row[]>(statement, [scope.businessId, ...parameters]);
  }
}
