import {
  changedSinceSql,
  type DueKind,
  profitChangeSql,
  type ProfitChangeKind,
  type ProfitParameters,
} from '@cod/shared';
import { receivedAtSql } from '../collections/collected-at.sql';
import { COLLECTION_OF_CORRECTION, COVERAGE_OF_CORRECTION, IS_OWED_BACK_CORRECTION } from './collection-lines.sql';
import { countedDueEntriesSql, IS_RETURN_FEE } from './finance-lines.sql';

const RECEIVED_AT = receivedAtSql('collection');
const ENTERED = { at: 'entry."occurredAt"', recordedAt: 'entry."createdAt"' } as const;

const returnFeesSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({
    kind: 'return-fee-changed',
    ...{ storeId: 'entry."storeId"', codOrderId: 'entry."codOrderId"', ...ENTERED },
  })}
  FROM carrier_charge_entry entry
  WHERE entry."businessId" = ${parameters.business} AND ${IS_RETURN_FEE} AND ${changedSinceSql(parameters, ENTERED)}`;

const dueChangesSql = (parameters: ProfitParameters, kind: ProfitChangeKind, due: DueKind): string => `
  ${profitChangeSql({ kind, storeId: 'due."storeId"', codOrderId: 'due."codOrderId"', ...ENTERED })}
  ${countedDueEntriesSql(due)} AND entry."businessId" = ${parameters.business}
    AND ${changedSinceSql(parameters, ENTERED)}`;

const HAS_DIFFERENCES = `EXISTS (
    SELECT FROM carrier_collection_difference difference
    WHERE difference."businessId" = collection."businessId" AND difference."collectionId" = collection.id)`;

const countedSomethingSql = ({ business }: ProfitParameters): string => `NOT collection."isOpeningBalance"
    AND (${HAS_DIFFERENCES} OR EXISTS (
      SELECT FROM carrier_charge_entry correction
      ${COVERAGE_OF_CORRECTION}
      WHERE correction."businessId" = ${business} AND ${IS_OWED_BACK_CORRECTION}
        AND covered."collectionId" = collection.id))`;

const collectionSql = (
  parameters: ProfitParameters,
  kind: ProfitChangeKind,
  recordedAt: string,
  condition: string,
): string => `
  ${profitChangeSql({ kind, storeId: 'NULL', at: RECEIVED_AT, recordedAt })}
  FROM carrier_collection collection
  WHERE collection."businessId" = ${parameters.business} AND ${condition}
    AND ${changedSinceSql(parameters, { at: RECEIVED_AT, recordedAt })}`;

const RELEASED = { at: RECEIVED_AT, recordedAt: 'released."releasedAt"' } as const;

const releasedSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({
    kind: 'collection-released',
    storeId: `CASE WHEN released."isUnpaid" THEN released."storeId" END`,
    ...{ codOrderId: 'released."codOrderId"', ...RELEASED },
  })}
  FROM carrier_collection_order released
  JOIN carrier_collection collection ON collection."businessId" = released."businessId"
    AND collection.id = released."collectionId"
  WHERE released."businessId" = ${parameters.business} AND ${HAS_DIFFERENCES}
    AND ${changedSinceSql(parameters, RELEASED)}`;

const LEFT_WITH_YOU = { at: RECEIVED_AT, recordedAt: 'correction."createdAt"' } as const;

const leftWithYouSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({
    kind: 'owed-back-corrected',
    ...{ storeId: 'correction."storeId"', codOrderId: 'correction."codOrderId"', ...LEFT_WITH_YOU },
  })}
  FROM carrier_charge_entry correction
  ${COLLECTION_OF_CORRECTION}
  WHERE correction."businessId" = ${parameters.business} AND ${IS_OWED_BACK_CORRECTION}
    AND ${changedSinceSql(parameters, LEFT_WITH_YOU)}`;

export const moneyChangesSql = (parameters: ProfitParameters): string =>
  [
    returnFeesSql(parameters),
    dueChangesSql(parameters, 'refund-changed', 'buyer-refund'),
    dueChangesSql(parameters, 'compensation-changed', 'carrier-compensation'),
    collectionSql(parameters, 'collection-told-late', 'collection."createdAt"', HAS_DIFFERENCES),
    collectionSql(parameters, 'collection-undone', 'collection."undoneAt"', countedSomethingSql(parameters)),
    releasedSql(parameters),
    leftWithYouSql(parameters),
  ].join('\n  UNION ALL');
