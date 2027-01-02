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
import {
  FILL_USES_SQL,
  freePackagingInReportSql,
  UNPRICED_PACKAGING_SQL,
} from '../missing-costs/unpriced-packaging.sql';
import { contextOf } from '../scope-context';
import { PackagingUseEntity } from './packaging-use.entity';

const MISSING = '(COUNT(DISTINCT gap."codOrderId") + COUNT(gap."movementId"))::int';

const listSql = (isOfReport: boolean): string => `
  SELECT packaging."storeId"::text AS "storeId", packaging.id::text AS "packagingId", packaging.name,
    COUNT(DISTINCT gap."codOrderId")::int AS orders, SUM(gap."lostUnits")::int AS "lostUnits", ${MISSING} AS missing,
    packaging."unitPrice" AS price
  FROM (${UNPRICED_PACKAGING_SQL}) gap
  JOIN packaging ON packaging."businessId" = $1 AND packaging."storeId" = gap."storeId"
    AND packaging.id = gap."packagingId"
  ${isOfReport ? `WHERE gap."packagingId" IN (${freePackagingInReportSql({ business: '$1::bigint', from: '$3::timestamptz', before: '$4::timestamptz' })})` : ''}
  GROUP BY packaging."storeId", packaging.id, packaging.name, packaging."unitPrice"
  ORDER BY packaging.id DESC`;

const FIND_SQL = `
  SELECT packaging.name, ${MISSING} AS missing
  FROM packaging
  LEFT JOIN (${UNPRICED_PACKAGING_SQL}) gap ON gap."packagingId" = packaging.id
  WHERE packaging."businessId" = $1 AND packaging."storeId" = ANY($2::bigint[]) AND packaging.id = $3
  GROUP BY packaging.id, packaging.name`;

@Injectable()
export class PackagingCostsRepository implements MissingPackagingCosts {
  constructor(private readonly connection: TransactionalConnection) {}

  all(scope: TenantScope, { storeIds, range }: CostReach): Promise<readonly MissingPackagingCost[]> {
    const days = range === undefined ? [] : [range.from, range.before];
    return this.run(scope, listSql(range !== undefined), [[...storeIds], ...days]);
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
