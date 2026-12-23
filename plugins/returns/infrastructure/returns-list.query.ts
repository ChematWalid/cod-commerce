import {
  type CodOrderListScope,
  decodeCodOrderCursor,
  inScope,
  LIST_ALIAS,
  listFilterOf,
  listFilterWhere,
  searchClauses,
} from '@cod/plugin-order-intake';
import { type TenantRepository, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Brackets, type SelectQueryBuilder, type WhereExpressionBuilder } from 'typeorm';
import type { ReturnsSearch, ReturnsWindow } from '../domain/ports/returns-reads.port';
import type { ReturnRecordEntity } from './return-record.entity';

/*
 * The returns list is `return_record` joined to its order (intake's alias, so intake's reach, search and filters
 * apply) and to the order whose parcel brings the goods. `tenantQuery` scopes `r` only, so every join names the
 * business and the store.
 */

const R = 'r';
const O = LIST_ALIAS;
/** The exchange order for an exchange, else the order itself. */
const P = 'p';

/** Who reads: the business, its returns and the orders of the caller's reach. */
export interface ReturnsSource {
  readonly scope: TenantScope;
  readonly records: TenantRepository<ReturnRecordEntity>;
  readonly reach: CodOrderListScope;
}

/** One return's key and parcel, as the select answers it. */
export interface ReturnKeyRaw {
  readonly id: string;
  readonly codOrderId: string;
  readonly storeId: string;
  readonly kind: ReturnRecordEntity['kind'];
  readonly openedAt: Date;
  readonly processedAt: Date | null;
  readonly cursorAt: string;
  readonly trackingNumber: string | null;
  readonly carrierAccountId: string | null;
}

/** A typed or scanned code in the spellings it may be stored in. */
export const codesOf = (code: string): string[] => [...new Set([code, code.toUpperCase(), code.toLowerCase()])];

const TRACKING_SQL = `${O}."trackingNumber" IN (:...codes) OR ${P}."trackingNumber" IN (:...codes)`;

/** A tracking number of either parcel, or what the orders list's own search finds (R10). */
function searchWhere(q: string): Brackets {
  const { search } = listFilterOf({ q }, { now: new Date() });
  const clauses = searchClauses(search);
  return new Brackets((where: WhereExpressionBuilder) => {
    where.where(TRACKING_SQL, { codes: codesOf(q) });
    if (clauses.length === 0) return;
    where.orWhere(
      new Brackets((all: WhereExpressionBuilder) => {
        for (const [sql, parameters] of clauses) all.andWhere(sql, parameters);
      }),
    );
  });
}

/** A scanned code is a whole number: never a phone or a name. */
const scannedWhere = (code: string): Brackets =>
  new Brackets((where: WhereExpressionBuilder) => {
    where.where(`${TRACKING_SQL} OR ${O}."orderNumber" IN (:...codes)`, { codes: codesOf(code) });
  });

function narrow(select: SelectQueryBuilder<ReturnRecordEntity>, search: ReturnsSearch, businessId: string): void {
  const { id, q, code, wilayaCodes, productId, openedFrom, openedBefore } = search;
  select.andWhere(listFilterWhere({ wilayaCodes, productId }, businessId));
  if (id !== undefined) select.andWhere(`${R}.id = :returnId`, { returnId: id });
  if (q !== undefined) select.andWhere(searchWhere(q));
  if (code !== undefined) select.andWhere(scannedWhere(code));
  if (openedFrom !== undefined) select.andWhere(`${R}.openedAt >= :openedFrom`, { openedFrom });
  if (openedBefore !== undefined) select.andWhere(`${R}.openedAt < :openedBefore`, { openedBefore });
}

/** Every return the search finds within the reach, unordered. */
export function matchingSelect(
  { scope, records, reach }: ReturnsSource,
  search: ReturnsSearch,
): SelectQueryBuilder<ReturnRecordEntity> {
  const sameScope = (alias: string): string => `${alias}."businessId" = ${R}."businessId"
    AND ${alias}."storeId" = ${R}."storeId"`;
  const select = tenantQuery(scope, records, R)
    .innerJoin('cod_order', O, `${sameScope(O)} AND ${O}.id = ${R}."codOrderId"`)
    .innerJoin('cod_order', P, `${sameScope(P)} AND ${P}.id = COALESCE(${R}."exchangeOrderId", ${R}."codOrderId")`)
    .andWhere(inScope(reach))
    .andWhere(`${R}.state IN (:...states)`, { states: [...search.states] });
  narrow(select, search, String(scope.businessId));
  return select;
}

/**
 * One window of keys, keyset on `(openedAt, id)`; the `(businessId, state, openedAt, id)` index serves a view. A
 * `before` window reads up from its cursor, so the caller turns it back.
 */
export function keysSelect(
  source: ReturnsSource,
  search: ReturnsSearch,
  { limit, after, before }: ReturnsWindow,
): SelectQueryBuilder<ReturnRecordEntity> {
  // Down the list is down in time for `newest`; `before` walks the other way.
  const descending = (search.sort === 'newest') === (before === undefined);
  const direction = descending ? 'DESC' : 'ASC';
  const select = matchingSelect(source, search)
    .select(`${R}.id`, 'id')
    .addSelect(`${R}.codOrderId`, 'codOrderId')
    .addSelect(`${R}.storeId`, 'storeId')
    .addSelect(`${R}.kind`, 'kind')
    .addSelect(`${R}.openedAt`, 'openedAt')
    .addSelect(`${R}.processedAt`, 'processedAt')
    // To the microsecond, as the cursor needs it: a JS `Date` would cut it to the millisecond.
    .addSelect(`to_char(${R}."openedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`, 'cursorAt')
    .addSelect(`${P}."trackingNumber"`, 'trackingNumber')
    .addSelect(`${P}."carrierAccountId"`, 'carrierAccountId')
    .orderBy(`${R}.openedAt`, direction)
    .addOrderBy(`${R}.id`, direction)
    .limit(limit);
  const cursor = after ?? before;
  if (cursor === undefined) return select;
  const { at, id } = decodeCodOrderCursor(cursor);
  const beyond = `(${R}."openedAt", ${R}.id) ${descending ? '<' : '>'}`;
  return select.andWhere(`${beyond} (CAST(:cursorAt AS timestamptz), CAST(:cursorId AS bigint))`, {
    cursorAt: at,
    cursorId: id,
  });
}
