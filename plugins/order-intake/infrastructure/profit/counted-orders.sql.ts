import {
  collectedAtSql,
  inRangeSql,
  ofStoreSql,
  type ProfitParameters,
  type ProfitStoreParameters,
  reachedBuyerSql,
} from '@cod/shared';
import { buyerPlacedSql } from '../buyer-placed';

type Range = Pick<ProfitParameters, 'from' | 'before'>;

export const REACHED_BUYER = reachedBuyerSql('o');
export const CAME_BACK = `(NOT ${REACHED_BUYER} AND o."returnedAt" IS NOT NULL AND o."lostAt" IS NULL)`;

export const isSaleSql = ({ business, store }: Pick<ProfitStoreParameters, 'business' | 'store'>): string =>
  `o."businessId" = ${business} AND ${ofStoreSql(store, 'o')} AND o."exchangeOfOrderId" IS NULL`;
export const endedInSql = (range: Range): string =>
  `((${REACHED_BUYER} OR ${CAME_BACK}) AND ${inRangeSql(range, collectedAtSql('o'))})`;
export const placedInSql = (range: Range): string =>
  `(${buyerPlacedSql('o')} AND NOT o."isSpam" AND ${inRangeSql(range, 'o."createdAt"')})`;
