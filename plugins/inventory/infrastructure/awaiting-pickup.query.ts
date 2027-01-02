import { Injectable } from '@nestjs/common';
import { FulfillmentLine, TransactionalConnection } from '@vendure/core';
import { AWAITING_PICKUP_STATUSES } from '../domain/constants';
import type { UnitsFor } from '../domain/locations/placed-units';
import type { AwaitingPickup, StoreScope } from '../domain/ports/stock-desk.port';
import { contextOf } from './scope-context';

const AWAITING_PICKUP_SQL = `
  SELECT origin."locationId"::text AS "locationId", sum(sent.quantity)::int AS units
  FROM parcel p
  JOIN order_line_reference sent ON sent."fulfillmentId" = p."fulfilmentId"
  JOIN order_line line ON line.id = sent."orderLineId" AND line."productVariantId" = $3
  LEFT JOIN parcel_origin origin ON origin."businessId" = p."businessId" AND origin."storeId" = p."storeId"
    AND origin."parcelId" = p.id
  WHERE p."businessId" = $1 AND p."storeId" = $2 AND (
    p.state = 'dispatched' AND p."trackingStatus" = ANY($4::text[])
    OR p.state = 'dispatching' AND p."trackingNumber" IS NOT NULL)
  GROUP BY origin."locationId"`;

@Injectable()
export class AwaitingPickupQuery implements AwaitingPickup {
  constructor(private readonly connection: TransactionalConnection) {}

  ofVariant({ scope, storeId }: StoreScope, variantId: string): Promise<readonly UnitsFor[]> {
    return this.connection
      .getRepository(contextOf(scope), FulfillmentLine)
      .query<readonly UnitsFor[]>(AWAITING_PICKUP_SQL, [
        scope.businessId,
        storeId,
        variantId,
        [...AWAITING_PICKUP_STATUSES],
      ]);
  }
}
