import type { ProfitParameters } from '@cod/shared';

export const PARAMETERS: ProfitParameters = {
  business: '$1::bigint',
  from: '$2::timestamptz',
  before: '$3::timestamptz',
};

export const STORE = '$4::bigint';

export const ofStoreSql = (alias: string): string => `(${STORE} IS NULL OR ${alias}."storeId" = ${STORE})`;

export const withinSql = (at: string): string => `(${at} >= ${PARAMETERS.from} AND ${at} < ${PARAMETERS.before})`;
