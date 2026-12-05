import { Brackets, type WhereExpressionBuilder } from 'typeorm';
import type { CodOrderListFilter } from '../domain/cod-order-list-filter';
import type { CodOrderSearch } from '../domain/cod-order-search';

/** The alias of `cod_order` in the list's select. */
export const LIST_ALIAS = 'o';
const o = LIST_ALIAS;

/** The parameter carrying the duplicate window in hours; the list sets it on every select. */
export const DUPLICATE_WINDOW_PARAMETER = 'duplicateWindowHours';

/**
 * A pending twin of the same store, phone and variant created within the window either side (D4512). Correlated on
 * the outer row's business and store, so another business's or store's orders never match; the window is data.
 */
export const DUPLICATE_SQL = `(${o}.status = 'Pending' AND EXISTS (
  SELECT 1 FROM cod_order twin
  JOIN cod_order_item twin_line ON twin_line."businessId" = twin."businessId" AND twin_line."storeId" = twin."storeId"
    AND twin_line."codOrderId" = twin.id
  JOIN cod_order_item own_line ON own_line."businessId" = ${o}."businessId" AND own_line."storeId" = ${o}."storeId"
    AND own_line."codOrderId" = ${o}.id AND own_line."variantId" = twin_line."variantId"
  WHERE twin."businessId" = ${o}."businessId" AND twin."storeId" = ${o}."storeId" AND twin.id <> ${o}.id
    AND twin.status = 'Pending'
    AND twin."phoneE164" = ${o}."phoneE164"
    AND twin."createdAt" BETWEEN ${o}."createdAt" - (CAST(:${DUPLICATE_WINDOW_PARAMETER} AS integer) * interval '1 hour')
      AND ${o}."createdAt" + (CAST(:${DUPLICATE_WINDOW_PARAMETER} AS integer) * interval '1 hour')))`;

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
const DUPLICATE_IDS_SQL = `SELECT own.id FROM cod_order own
  JOIN cod_order twin ON twin."businessId" = own."businessId" AND twin."storeId" = own."storeId"
    AND twin."phoneE164" = own."phoneE164" AND twin.id <> own.id AND twin.status = 'Pending'
    AND twin."createdAt" BETWEEN own."createdAt" - (CAST(:${DUPLICATE_WINDOW_PARAMETER} AS integer) * interval '1 hour')
      AND own."createdAt" + (CAST(:${DUPLICATE_WINDOW_PARAMETER} AS integer) * interval '1 hour')
  JOIN cod_order_item twin_line ON twin_line."businessId" = twin."businessId" AND twin_line."storeId" = twin."storeId"
    AND twin_line."codOrderId" = twin.id
  JOIN cod_order_item own_line ON own_line."businessId" = own."businessId" AND own_line."storeId" = own."storeId"
    AND own_line."codOrderId" = own.id AND own_line."variantId" = twin_line."variantId"
  WHERE own."businessId" = CAST(:${SET_BUSINESS_PARAMETER} AS bigint) AND own.status = 'Pending'`;

/**
 * The row has a line naming `:${parameter}` in `column`, read as the business's set of such orders (index-only on
 * `cod_order_item_product` / `_variant`) and hashed once: a correlated probe per row read the line index cold for
 * every order the newest-first walk passed (2.2 s p95 at 1 M orders, docs/evidence/P4.S2/explain).
 */
const lineWith = (column: 'productId' | 'variantId', parameter: string): string => `${o}.id IN (
  SELECT line."codOrderId" FROM cod_order_item line
  WHERE line."businessId" = CAST(:${SET_BUSINESS_PARAMETER} AS bigint) AND line."${column}" = :${parameter})`;

/**
 * A where clause and its own parameters; applied only when the filter names its field. Parameter names never reuse the
 * scope's (`assigneeId`, `allStoreIds`): one would silently replace the reach.
 */
type Clause = readonly [sql: string, parameters?: Record<string, unknown>];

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
      lineWith('productId', 'lineProductId'),
      { lineProductId: filter.productId, [SET_BUSINESS_PARAMETER]: businessId },
    ],
    filter.variantId !== undefined && [
      lineWith('variantId', 'lineVariantId'),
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
function searchClauses(search: CodOrderSearch | undefined): Clause[] {
  if (search === undefined) return [];
  if (search.kind === 'orderNumber')
    return [[`${o}.orderNumber = :searchNumber`, { searchNumber: search.orderNumber }]];
  if (search.kind === 'phone') return [[`${o}.phoneE164 = :searchPhone`, { searchPhone: search.phoneE164 }]];
  return search.words.map((word, index): Clause => {
    const parameter = `searchWord${String(index)}`;
    return [`CAST(:${parameter} AS text) <% ${o}."searchText"`, { [parameter]: word }];
  });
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
      ...searchClauses(filter.search),
    ]) {
      where.andWhere(sql, parameters);
    }
  });
