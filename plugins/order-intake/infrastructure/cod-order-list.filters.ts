import { Brackets, type WhereExpressionBuilder } from 'typeorm';
import type { CodOrderListFilter } from '../domain/cod-order-list-filter';
import { STATES_WITH_GOODS_TO_SEND } from '../domain/order-line-stock';
import type { CodOrderSearch } from '../domain/cod-order-search';
import { buyerPlacedSql } from './buyer-placed';
import { type Clause, trackingClauses } from './cod-order-tracking.filters';
import { shortOrderIdsSql } from './order-stock.sql';

/** The alias of `cod_order` in the list's select. */
export const LIST_ALIAS = 'o';
const o = LIST_ALIAS;

/** The parameter carrying the duplicate window in hours; the list sets it on every select. */
export const DUPLICATE_WINDOW_PARAMETER = 'duplicateWindowHours';

/** The `ON` condition and the line joins that make one `cod_order` alias a twin of another. */
export interface TwinJoin {
  readonly on: string;
  readonly lines: string;
}

const windowParameter = `(CAST(:${DUPLICATE_WINDOW_PARAMETER} AS integer) * interval '1 hour')`;

/**
 * `twin` is a pending order of `own`'s business, store and phone, created within the window either side, sharing a
 * variant with `own` (D4512). Neither may be an exchange: it is bound to the order it exchanges (P5.S3, R23). The list's
 * flag, its duplicates-only set and the merge's twins read share it, so they never disagree; the window is data.
 */
export const twinJoinSql = (own: string, twin: string): TwinJoin => ({
  on: `${twin}."businessId" = ${own}."businessId" AND ${twin}."storeId" = ${own}."storeId" AND ${twin}.id <> ${own}.id
    AND ${twin}.status = 'Pending' AND ${twin}."phoneE164" = ${own}."phoneE164"
    AND ${own}."exchangeOfOrderId" IS NULL AND ${twin}."exchangeOfOrderId" IS NULL
    AND ${buyerPlacedSql(own)} AND ${buyerPlacedSql(twin)}
    AND ${twin}."createdAt" BETWEEN ${own}."createdAt" - ${windowParameter} AND ${own}."createdAt" + ${windowParameter}`,
  lines: `JOIN cod_order_item ${twin}_line ON ${twin}_line."businessId" = ${twin}."businessId"
      AND ${twin}_line."storeId" = ${twin}."storeId" AND ${twin}_line."codOrderId" = ${twin}.id
    JOIN cod_order_item ${own}_line ON ${own}_line."businessId" = ${own}."businessId"
      AND ${own}_line."storeId" = ${own}."storeId" AND ${own}_line."codOrderId" = ${own}.id
      AND ${own}_line."variantId" = ${twin}_line."variantId"`,
});

const listTwin = twinJoinSql(o, 'twin');
const twinExistsSql = (extra: string): string => `(${o}.status = 'Pending' AND EXISTS (
  SELECT 1 FROM cod_order twin ${listTwin.lines} WHERE ${listTwin.on}${extra}))`;

/**
 * A pending twin of the same store, phone and variant created within the window either side (D4512). Correlated on
 * the outer row's business and store, so another business's or store's orders never match.
 */
export const DUPLICATE_SQL = twinExistsSql('');

/** The parameter naming the order whose twins {@link TWIN_OF_SQL} keeps. */
export const TWIN_OF_PARAMETER = 'twinOfId';

/** The row is a {@link DUPLICATE_SQL} twin of the order `:twinOfId` (the predicate is symmetric). */
export const TWIN_OF_SQL = twinExistsSql(` AND twin.id = CAST(:${TWIN_OF_PARAMETER} AS bigint)`);

/**
 * The parameter carrying the business of the uncorrelated id sets below; the same business as the list's tenant scope,
 * so a set never holds another business's orders (ADR 0002). The outer select still narrows to the stores.
 */
const SET_BUSINESS_PARAMETER = 'setBusinessId';

/**
 * The ids of the business's pending orders that have a {@link DUPLICATE_SQL} twin, as one uncorrelated set: the
 * duplicates-only list then hashes it once instead of probing every pending row, which scanned the whole business when
 * few duplicates exist (3.6 s p95 at 1 M orders, docs/evidence/P4.S2/explain). The `cod_order_pending_twins` partial
 * index serves both sides of the self-join.
 */
const setTwin = twinJoinSql('own', 'twin');
const DUPLICATE_IDS_SQL = `SELECT own.id FROM cod_order own
  JOIN cod_order twin ON ${setTwin.on}
  ${setTwin.lines}
  WHERE own."businessId" = CAST(:${SET_BUSINESS_PARAMETER} AS bigint) AND own.status = 'Pending'`;

const goodsWith = (column: 'productId' | 'variantId', parameter: string): string => `${o}.id IN (
  SELECT line."codOrderId" FROM cod_order_item line
  WHERE line."businessId" = CAST(:${SET_BUSINESS_PARAMETER} AS bigint) AND line."${column}" = :${parameter}
  UNION ALL
  SELECT pack."codOrderId" FROM cod_order_item_component packed
  JOIN cod_order_item pack ON pack."businessId" = packed."businessId" AND pack."storeId" = packed."storeId"
    AND pack.id = packed."itemId"
  WHERE packed."businessId" = CAST(:${SET_BUSINESS_PARAMETER} AS bigint) AND packed."${column}" = :${parameter})`;

const SHORT_STORES_PARAMETER = 'shortInStores';
const SHORT_IDS_PARAMETER = 'shortAmongIds';
const IN_THE_STORES = `own."storeId" IN (:...${SHORT_STORES_PARAMETER})`;
const AMONG_THE_IDS = `${IN_THE_STORES} AND own.id IN (:...${SHORT_IDS_PARAMETER})`;

function stockClauses({ shortInStores, ids }: CodOrderListFilter, businessId: string): Clause[] {
  if (shortInStores === undefined) return [];
  if (shortInStores.length === 0 || ids?.length === 0) return [['FALSE']];
  const shortIds = shortOrderIdsSql({
    businessId: `CAST(:${SET_BUSINESS_PARAMETER} AS bigint)`,
    among: ids === undefined ? IN_THE_STORES : AMONG_THE_IDS,
  });
  const parameters = {
    [SET_BUSINESS_PARAMETER]: businessId,
    [SHORT_STORES_PARAMETER]: [...shortInStores],
    ...(ids === undefined ? {} : { [SHORT_IDS_PARAMETER]: [...ids] }),
  };
  return [within('status', 'statesToSend', STATES_WITH_GOODS_TO_SEND), [`${o}.id IN (${shortIds})`, parameters]];
}

/*
 * A clause applies only when the filter names its field. Parameter names never reuse the scope's (`assigneeId`,
 * `allStoreIds`): one would silently replace the reach.
 */

/** `column IN (:...parameter)`; an empty IN list is not SQL, and nothing named means no row. */
const within = (column: string, parameter: string, values: readonly string[]): Clause =>
  values.length === 0 ? ['FALSE'] : [`${o}.${column} IN (:...${parameter})`, { [parameter]: [...values] }];

function statusClauses(filter: CodOrderListFilter): Clause[] {
  const clauses: Clause[] = [];
  const { statuses, excludedStatuses } = filter;
  if (statuses !== undefined) clauses.push(within('status', 'statuses', statuses));
  if (excludedStatuses !== undefined && excludedStatuses.length > 0) {
    clauses.push([`${o}.status NOT IN (:...excludedStatuses)`, { excludedStatuses: [...excludedStatuses] }]);
  }
  return clauses;
}

function dateClauses(filter: CodOrderListFilter): Clause[] {
  const clauses: (Clause | false)[] = [
    filter.createdFrom !== undefined && [`${o}.createdAt >= :createdFrom`, { createdFrom: filter.createdFrom }],
    filter.createdBefore !== undefined && [`${o}.createdAt < :createdBefore`, { createdBefore: filter.createdBefore }],
  ];
  return clauses.filter((clause): clause is Clause => clause !== false);
}

function rowClauses(filter: CodOrderListFilter): Clause[] {
  const clauses: (Clause | false)[] = [
    filter.ids !== undefined && within('id', 'filterIds', filter.ids),
    filter.customStatusId !== undefined && [
      `${o}.customStatusId = :customStatusId`,
      { customStatusId: filter.customStatusId },
    ],
    filter.wilayaCodes !== undefined && [
      `${o}.wilayaCode IN (:...wilayaCodes)`,
      { wilayaCodes: [...filter.wilayaCodes] },
    ],
    filter.assigneeId === null && [`${o}.assigneeId IS NULL`],
    typeof filter.assigneeId === 'string' && [
      `${o}.assigneeId = :filterAssigneeId`,
      { filterAssigneeId: filter.assigneeId },
    ],
    filter.deliveryType !== undefined && [`${o}.deliveryType = :deliveryType`, { deliveryType: filter.deliveryType }],
    filter.hasDiscount !== undefined && [`${o}.hasDiscount = :hasDiscount`, { hasDiscount: filter.hasDiscount }],
    filter.itemCountMin !== undefined && [`${o}.itemCount >= :itemCountMin`, { itemCountMin: filter.itemCountMin }],
    filter.itemCountMax !== undefined && [`${o}.itemCount <= :itemCountMax`, { itemCountMax: filter.itemCountMax }],
  ];
  return clauses.filter((clause): clause is Clause => clause !== false);
}

function offerClauses(filter: CodOrderListFilter, businessId: string): Clause[] {
  const clauses: (Clause | false)[] = [
    filter.productId !== undefined && [
      goodsWith('productId', 'lineProductId'),
      { lineProductId: filter.productId, [SET_BUSINESS_PARAMETER]: businessId },
    ],
    filter.variantId !== undefined && [
      goodsWith('variantId', 'lineVariantId'),
      { lineVariantId: filter.variantId, [SET_BUSINESS_PARAMETER]: businessId },
    ],
    filter.isDuplicate === true && [`${o}.id IN (${DUPLICATE_IDS_SQL})`, { [SET_BUSINESS_PARAMETER]: businessId }],
    filter.isDuplicate === false && [`NOT ${DUPLICATE_SQL}`],
    filter.offerId !== undefined && [`${o}."offerIds" @> ARRAY[CAST(:offerId AS bigint)]`, { offerId: filter.offerId }],
    // Containment keeps the `appliedOffers` GIN path open; codes are stored normalised, as the filter reads them.
    filter.promoCode !== undefined && [
      `${o}."appliedOffers" @> CAST(:appliedCode AS jsonb)`,
      { appliedCode: JSON.stringify([{ code: filter.promoCode }]) },
    ],
  ];
  return clauses.filter((clause): clause is Clause => clause !== false);
}

/**
 * The search clause (D4205): a number or a phone on its B-tree column alone; words each by word similarity (`<%`, the
 * operator the trigram index serves) against `searchText`, all of them. No rank sort: the list stays keyset-ordered.
 */
export function searchClauses(search: CodOrderSearch | undefined): Clause[] {
  if (search === undefined) return [];
  if (search.kind === 'orderNumber')
    return [[`${o}.orderNumber = :searchNumber`, { searchNumber: search.orderNumber }]];
  if (search.kind === 'phone') return [[`${o}.phoneE164 = :searchPhone`, { searchPhone: search.phoneE164 }]];
  return search.words.map((word, index): Clause => {
    const parameter = `searchWord${String(index)}`;
    return [`CAST(:${parameter} AS text) <% ${o}."searchText"`, { [parameter]: word }];
  });
}

/** The order search, with an exact tracking number beside it on the tracking page. */
function textClauses({ search, tracking }: CodOrderListFilter): Clause[] {
  const clauses = searchClauses(search);
  if (tracking?.number === undefined) return clauses;
  const sql = clauses.map(([clause]) => clause).join(' AND ') || 'FALSE';
  const parameters = Object.assign({ trackingNumber: tracking.number }, ...clauses.map(([, p]) => p)) as Record<
    string,
    unknown
  >;
  return [[`(${o}."trackingNumber" = :trackingNumber OR (${sql}))`, parameters]];
}

/**
 * Every clause of `filter`, its search included, ANDed (D4213). The caller keeps the business and store scope;
 * `businessId` is that scope's business, which the duplicates-only set names on its own.
 */
export const listFilterWhere = (filter: CodOrderListFilter, businessId: string): Brackets =>
  new Brackets((where: WhereExpressionBuilder) => {
    where.where('TRUE');
    for (const [sql, parameters] of [
      ...statusClauses(filter),
      ...dateClauses(filter),
      ...rowClauses(filter),
      ...offerClauses(filter, businessId),
      ...stockClauses(filter, businessId),
      ...(filter.tracking === undefined ? [] : trackingClauses(o, filter.tracking)),
      ...textClauses(filter),
    ]) {
      where.andWhere(sql, parameters);
    }
  });
