import {
  businessDaySql,
  COLLECTION_DIFFERENCE_CATEGORIES,
  COLLECTION_DIFFERENCES,
  inRangeSql,
  type ProfitLineKey,
  type ProfitParameters,
  profitRowSql,
  quotedListSql,
  shareSql,
} from '@cod/shared';
import { receivedAtSql } from '../collections/collected-at.sql';

const RECEIVED_AT = receivedAtSql('collection');
const DAY = businessDaySql(RECEIVED_AT);

export const standingCollectionsSql = (parameters: ProfitParameters): string =>
  `collection."businessId" = ${parameters.business} AND collection."undoneAt" IS NULL
    AND ${inRangeSql(parameters, RECEIVED_AT)}`;

const ofCollection = (table: string): string =>
  `${table}."businessId" = collection."businessId" AND ${table}."collectionId" = collection.id`;

const differencesOn = (line: ProfitLineKey): string => {
  const categories = COLLECTION_DIFFERENCE_CATEGORIES.filter((key) => COLLECTION_DIFFERENCES[key].profitLine === line);
  return `difference.category IN (${quotedListSql(categories)})`;
};

export const COVERAGE_OF_CORRECTION = `JOIN carrier_charge_entry owed ON owed."businessId" = correction."businessId"
    AND owed.id = correction."aboutEntryId"
  JOIN carrier_collection_order covered ON covered."businessId" = owed."businessId" AND covered.id = owed."coverageId"`;

export const IS_OWED_BACK_CORRECTION = `correction.kind = 'payout-owed-back-correction'`;

export const COLLECTION_OF_CORRECTION = `${COVERAGE_OF_CORRECTION}
  JOIN carrier_collection collection ON collection."businessId" = covered."businessId"
    AND collection.id = covered."collectionId"`;

const PAID_COVERAGE = `covered."undoneAt" IS NULL AND covered."releasedAt" IS NULL AND NOT covered."isUnpaid"`;

const deliveryFeesSql = (parameters: ProfitParameters): string => `
  ${profitRowSql({
    line: 'carrier-delivery-fees',
    ...{ storeId: 'fee."storeId"', codOrderId: 'fee."codOrderId"', day: 'fee.day', amount: 'fee.amount' },
    splitBy: 'ordered',
  })}
  FROM (
    SELECT covered."storeId", covered."codOrderId", ${DAY} AS day,
      ${shareSql({ amount: 'difference.amount', weight: '1', among: 'difference.id', by: 'covered.id' })} AS amount
    FROM carrier_collection collection
    JOIN carrier_collection_difference difference ON ${ofCollection('difference')}
      AND ${differencesOn('carrier-delivery-fees')}
    LEFT JOIN carrier_collection_order covered ON ${ofCollection('covered')} AND ${PAID_COVERAGE}
    WHERE ${standingCollectionsSql(parameters)}
  ) fee`;

const otherDifferencesSql = (parameters: ProfitParameters): string => `
  ${profitRowSql({ line: 'unpaid-cash', storeId: 'NULL', day: DAY, amount: 'difference.amount' })}
  FROM carrier_collection collection
  JOIN carrier_collection_difference difference ON ${ofCollection('difference')} AND ${differencesOn('unpaid-cash')}
  WHERE ${standingCollectionsSql(parameters)}`;

const neverPaidSql = (parameters: ProfitParameters): string => `
  ${profitRowSql({
    line: 'unpaid-cash',
    ...{ storeId: 'covered."storeId"', codOrderId: 'covered."codOrderId"', day: DAY, amount: '-covered.amount' },
    splitBy: 'accepted',
  })}
  FROM carrier_collection collection
  JOIN carrier_collection_order covered ON ${ofCollection('covered')} AND covered."isUnpaid"
    AND covered."undoneAt" IS NULL AND covered."releasedAt" IS NULL
  WHERE ${standingCollectionsSql(parameters)}`;

const leftWithYouSql = (parameters: ProfitParameters): string => `
  ${profitRowSql({
    line: 'unpaid-cash',
    ...{ storeId: 'correction."storeId"', codOrderId: 'correction."codOrderId"', day: DAY },
    amount: '-correction.amount',
    splitBy: 'accepted',
  })}
  FROM carrier_charge_entry correction
  ${COLLECTION_OF_CORRECTION}
  WHERE correction."businessId" = ${parameters.business} AND ${IS_OWED_BACK_CORRECTION}
    AND ${standingCollectionsSql(parameters)}`;

export const collectionLinesSql = (parameters: ProfitParameters): string =>
  [deliveryFeesSql, otherDifferencesSql, neverPaidSql, leftWithYouSql]
    .map((linesSql) => linesSql(parameters))
    .join('\n  UNION ALL');
