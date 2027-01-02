import { type TenantRepository, tenantQuery } from '@cod/plugin-tenancy';
import { collectedCashSql, type TenantScope } from '@cod/shared';
import type { SelectQueryBuilder } from 'typeorm';
import { CANCELLED_COD_ORDER_STATUS } from '../domain/constants';
import type { CodOrderEntity } from './cod-order.entity';

const HOLDER = 'holder';
const ASKED_OFFERS = '(SELECT DISTINCT unnest(CAST(:offerIds AS text[])) AS "offerId")';
const HOLDS_THE_OFFER = `holder."appliedOffers" @> jsonb_build_array(jsonb_build_object('offerId', asked."offerId"))`;
const TAKEN_OFF = `(SELECT SUM(CAST(used.offer->>'amount' AS bigint))
  FROM jsonb_array_elements(holder."appliedOffers") AS used(offer) WHERE used.offer->>'offerId' = asked."offerId")`;

export interface OfferFiguresRow {
  readonly offerId: string;
  readonly orders: string;
  readonly deliveredRevenue: string;
  readonly discountGiven: string;
}

export const offerFiguresQuery = (
  scope: TenantScope,
  orders: TenantRepository<CodOrderEntity>,
  { storeId, offerIds }: { readonly storeId: string; readonly offerIds: readonly string[] },
): SelectQueryBuilder<CodOrderEntity> =>
  tenantQuery(scope, orders, HOLDER)
    .innerJoin(ASKED_OFFERS, 'asked', HOLDS_THE_OFFER, { offerIds })
    .andWhere('holder."storeId" = :storeId', { storeId })
    .andWhere('holder."status" <> :cancelled', { cancelled: CANCELLED_COD_ORDER_STATUS })
    .select('asked."offerId"', 'offerId')
    .addSelect('COUNT(*)', 'orders')
    .addSelect(`SUM(${collectedCashSql(HOLDER)})`, 'deliveredRevenue')
    .addSelect(`SUM(${TAKEN_OFF})`, 'discountGiven')
    .groupBy('asked."offerId"');
