import { neverFoundSql } from '@cod/plugin-inventory';
import { orderUnitsWorthSql } from '@cod/plugin-order-intake';
import { creditMovesSql, replacedUnitsSql, returnedUnitsSql } from '@cod/plugin-returns';
import { ofStoreSql, type ProfitLineKey, type ProfitStoreParameters, shareSql } from '@cod/shared';
import { profitLinesSql } from './profit-lines.sql';

const [GOODS, AD_SPEND] = ['goods', 'ad-spend'] as const satisfies readonly ProfitLineKey[];
const isGoodsSql = (alias: string): string => `${alias}.line = '${GOODS}' AS "isGoods"`;
const IS_OF_AN_ORDER = `(entry."splitBy" IS NOT NULL AND entry."codOrderId" IS NOT NULL
    AND entry."productId" IS NULL)`;
const AMONG =
  'weighed."storeId", weighed."codOrderId", weighed."returnId", weighed."isGoods", weighed."splitBy", weighed."isCredit"';

const shareBySql = (weight: 'worth' | 'units' | 'rest'): string =>
  shareSql({
    ...{ amount: 'weighed.amount', weight: `weighed.${weight}`, among: AMONG },
    by: 'weighed."itemId", weighed."componentId"',
  });

const worthOfSql = (units: string): string => `unit."orderedWorth" * (${units}) / unit."orderedUnits"`;
const sameUnitSql = (other: string): string => `unit."storeId" = ${other}."storeId"
      AND unit."codOrderId" = ${other}."codOrderId" AND unit."itemId" = ${other}."itemId"
      AND unit."componentId" IS NOT DISTINCT FROM ${other}."componentId"`;
const UNIT = 'unit."codOrderId" AS "unitOrderId", unit."itemId", unit."componentId", unit."productId"';

const byOwnUnitsSql = (parameters: ProfitStoreParameters, splitBy: 'accepted' | 'ordered'): string => `
    SELECT pooled.*, ${UNIT}, unit."${splitBy}Worth" AS worth, unit."${splitBy}Units" AS units,
      unit."orderedUnits" AS rest
    FROM pooled
    LEFT JOIN (${orderUnitsWorthSql(parameters)}) unit ON unit."storeId" = pooled."storeId"
      AND unit."codOrderId" = pooled."codOrderId"
    WHERE pooled."splitBy" = '${splitBy}'`;

const byReturnedUnitsSql = (parameters: ProfitStoreParameters): string => {
  const back = { ...parameters, neverFound: neverFoundSql(parameters), onlyReturn: 'pooled."returnId"' };
  return `
    SELECT pooled.*, ${UNIT}, ${worthOfSql('back.arrived - back.refused')}, back.arrived - back.refused, back.quantity
    FROM pooled
    LEFT JOIN LATERAL (${returnedUnitsSql(back)}) back ON TRUE
    LEFT JOIN (${orderUnitsWorthSql(parameters)}) unit ON ${sameUnitSql('back')}
    WHERE pooled."splitBy" = 'returned'`;
};

const byReplacedUnitsSql = (parameters: ProfitStoreParameters): string => `
    SELECT pooled.*, ${UNIT}, ${worthOfSql('replaced.quantity')}, replaced.quantity, replaced.quantity
    FROM pooled
    LEFT JOIN (${replacedUnitsSql(parameters)}) replaced ON replaced."storeId" = pooled."storeId"
      AND replaced."exchangeOrderId" = pooled."codOrderId"
    LEFT JOIN (${orderUnitsWorthSql(parameters)}) unit ON ${sameUnitSql('replaced')}
    WHERE pooled."splitBy" = 'replaced'`;

/** The amounts of the report, and the credit that moves between products, each given to the product and the order it is for; `isOfProduct` is false for what no product can carry (D6408, D6437). */
export const allottedAmountsSql = (parameters: ProfitStoreParameters): string => `
  WITH entry AS MATERIALIZED (
    SELECT listed.*, ${isGoodsSql('listed')}, FALSE AS "isCredit" FROM (${profitLinesSql(parameters)}) listed
    WHERE ${ofStoreSql(parameters.store, 'listed')}
    UNION ALL
    SELECT moved.*, ${isGoodsSql('moved')}, TRUE FROM (${creditMovesSql(parameters)}) moved
    WHERE ${ofStoreSql(parameters.store, 'moved')}
  ), pooled AS MATERIALIZED (
    SELECT entry."storeId", entry."codOrderId", entry."returnId", entry."isGoods", entry."isCredit",
      CASE WHEN entry."splitBy" = 'returned' AND entry."returnId" IS NULL THEN 'replaced' ELSE entry."splitBy" END
        AS "splitBy", SUM(entry.amount) AS amount, bool_or(entry."isUnknown") AS "isUnknown"
    FROM entry WHERE ${IS_OF_AN_ORDER}
    GROUP BY 1, 2, 3, 4, 5, 6
  ), weighed AS (${[
    byOwnUnitsSql(parameters, 'accepted'),
    byOwnUnitsSql(parameters, 'ordered'),
    byReturnedUnitsSql(parameters),
    byReplacedUnitsSql(parameters),
  ].join('\n    UNION ALL')}
  )
  SELECT weighed."storeId", weighed."unitOrderId" AS "codOrderId", weighed."productId",
    weighed."itemId" IS NOT NULL AS "isOfProduct", NULL::text AS "adId", FALSE AS "isAdSpend",
    weighed."isGoods", weighed."isCredit", weighed."isUnknown",
    COALESCE(${shareBySql('worth')}, ${shareBySql('units')}, ${shareBySql('rest')}, weighed.amount)::bigint AS amount
  FROM weighed
  UNION ALL
  SELECT entry."storeId", entry."codOrderId", entry."productId",
    entry."productId" IS NOT NULL OR entry."itemId" IS NOT NULL, entry."adId", entry.line = '${AD_SPEND}',
    entry."isGoods", entry."isCredit", entry."isUnknown", entry.amount
  FROM entry WHERE NOT ${IS_OF_AN_ORDER}`;
