import { neverFoundSql } from '@cod/plugin-inventory';
import { orderUnitsWorthSql } from '@cod/plugin-order-intake';
import { creditMovesSql, replacedUnitsSql, returnedUnitsSql } from '@cod/plugin-returns';
import { ofStoreSql, type ProfitLineKey, type ProfitSplit, type ProfitStoreParameters, shareSql } from '@cod/shared';
import { profitLinesSql } from './profit-lines.sql';

const [GOODS, AD_SPEND] = ['goods', 'ad-spend'] as const satisfies readonly ProfitLineKey[];

const columnsSql = (alias: string, columns: readonly string[]): string =>
  columns.map((column) => `${alias}."${column}"`).join(', ');

const KEPT = ['storeId', 'codOrderId', 'itemId', 'returnId', 'productId', 'adId', 'splitBy', 'isUnknown', 'amount'];
const IS_OF_ORDER = `listed."splitBy" IS NOT NULL AND listed."codOrderId" IS NOT NULL AND listed."itemId" IS NULL
      AND listed."productId" IS NULL`;

const entrySql = (linesSql: string, { store }: ProfitStoreParameters, isCredit: boolean): string => `
    SELECT ${columnsSql('listed', KEPT)}, listed.line = '${GOODS}' AS "isGoods", listed.line = '${AD_SPEND}' AS "isAdSpend",
      ${IS_OF_ORDER} AS "isOfOrder", ${String(isCredit)} AS "isCredit"
    FROM (${linesSql}) listed
    WHERE ${ofStoreSql(store, 'listed')}`;

const AMONG = ['storeId', 'codOrderId', 'returnId', 'isGoods', 'splitBy', 'isCredit'];
const isWeighedBySql = (weight: 'worth' | 'units'): string =>
  `SUM(joined.${weight}) OVER (PARTITION BY ${columnsSql('joined', AMONG)}) > 0`;
const WEIGHT = `CASE WHEN ${isWeighedBySql('worth')} THEN joined.worth WHEN ${isWeighedBySql('units')} THEN joined.units
      ELSE joined.rest END`;
const SHARE = shareSql({
  ...{ amount: 'weighed.amount', weight: 'weighed.weight', among: columnsSql('weighed', AMONG) },
  by: 'weighed."itemId", weighed."componentId"',
});

const worthOfSql = (units: string): string => `unit."orderedWorth" * (${units}) / unit."orderedUnits"`;
const sameUnitSql = (other: string): string => `unit."storeId" = ${other}."storeId"
      AND unit."codOrderId" = ${other}."codOrderId" AND unit."itemId" = ${other}."itemId"
      AND unit."componentId" IS NOT DISTINCT FROM ${other}."componentId"`;
const UNIT = 'unit."codOrderId" AS "unitOrderId", unit."itemId", unit."componentId", unit."productId"';

const byOwnUnitsSql =
  (splitBy: 'accepted' | 'ordered') =>
  (parameters: ProfitStoreParameters): string => `
    SELECT pooled.*, ${UNIT}, unit."${splitBy}Worth" AS worth, unit."${splitBy}Units" AS units,
      unit."orderedUnits" AS rest
    FROM pooled
    LEFT JOIN (${orderUnitsWorthSql(parameters)}) unit ON unit."storeId" = pooled."storeId"
      AND unit."codOrderId" = pooled."codOrderId"`;

const byReturnedUnitsSql = (parameters: ProfitStoreParameters): string => {
  const back = { ...parameters, neverFound: neverFoundSql(parameters), onlyReturn: 'pooled."returnId"' };
  return `
    SELECT pooled.*, ${UNIT}, ${worthOfSql('back.arrived - back.refused')} AS worth,
      back.arrived - back.refused AS units, back.quantity AS rest
    FROM pooled
    LEFT JOIN LATERAL (${returnedUnitsSql(back)}) back ON TRUE
    LEFT JOIN (${orderUnitsWorthSql(parameters)}) unit ON ${sameUnitSql('back')}`;
};

const byReplacedUnitsSql = (parameters: ProfitStoreParameters): string => `
    SELECT pooled.*, ${UNIT}, ${worthOfSql('replaced.quantity')} AS worth, replaced.quantity AS units,
      replaced.quantity AS rest
    FROM pooled
    LEFT JOIN (${replacedUnitsSql(parameters)}) replaced ON replaced."storeId" = pooled."storeId"
      AND replaced."exchangeOrderId" = pooled."codOrderId"
    LEFT JOIN (${orderUnitsWorthSql(parameters)}) unit ON ${sameUnitSql('replaced')}`;

const UNITS_BY: Readonly<Record<ProfitSplit, (parameters: ProfitStoreParameters) => string>> = {
  accepted: byOwnUnitsSql('accepted'),
  ordered: byOwnUnitsSql('ordered'),
  returned: byReturnedUnitsSql,
  replaced: byReplacedUnitsSql,
};

const joinedSql = (parameters: ProfitStoreParameters): string =>
  Object.entries(UNITS_BY)
    .map(([splitBy, unitsSql]) => `${unitsSql(parameters)}\n    WHERE pooled."splitBy" = '${splitBy}'`)
    .join('\n    UNION ALL');

export const allottedAmountsSql = (parameters: ProfitStoreParameters): string => `
  WITH entry AS MATERIALIZED (${entrySql(profitLinesSql(parameters), parameters, false)}
    UNION ALL${entrySql(creditMovesSql(parameters), parameters, true)}
  ), pooled AS MATERIALIZED (
    SELECT entry."storeId", entry."codOrderId", entry."returnId", entry."isGoods", entry."isCredit",
      CASE WHEN entry."splitBy" = 'returned' AND entry."returnId" IS NULL THEN 'replaced' ELSE entry."splitBy" END
        AS "splitBy", SUM(entry.amount) AS amount, bool_or(entry."isUnknown") AS "isUnknown"
    FROM entry WHERE entry."isOfOrder"
    GROUP BY 1, 2, 3, 4, 5, 6
  ), weighed AS (
    SELECT joined.*, ${WEIGHT} AS weight FROM (${joinedSql(parameters)}
    ) joined
  )
  SELECT weighed."storeId", weighed."unitOrderId" AS "codOrderId", weighed."productId",
    weighed."itemId" IS NOT NULL AS "isOfProduct", NULL::text AS "adId", FALSE AS "isAdSpend",
    weighed."isGoods", weighed."isCredit", weighed."isUnknown",
    COALESCE(${SHARE}, weighed.amount)::bigint AS amount
  FROM weighed
  UNION ALL
  SELECT entry."storeId", entry."codOrderId", entry."productId",
    entry."productId" IS NOT NULL OR entry."itemId" IS NOT NULL, entry."adId", entry."isAdSpend",
    entry."isGoods", entry."isCredit", entry."isUnknown", entry.amount
  FROM entry WHERE NOT entry."isOfOrder"`;
