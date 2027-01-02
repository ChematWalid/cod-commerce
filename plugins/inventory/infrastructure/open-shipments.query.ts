import { askedByThisDispatchSql, parcelUnsettledSql } from '@cod/plugin-carriers';
import { Injectable } from '@nestjs/common';
import { FulfillmentLine, TransactionalConnection } from '@vendure/core';
import type { OpenShipment, PackedParcel } from '../domain/open-shipment';
import type { OpenShipments, ShipmentsAsked } from '../domain/ports/stock-desk.port';
import { contextOf } from './scope-context';

type FlatShipment = Omit<OpenShipment, 'parcel'> & {
  readonly originId: string | null;
  readonly packedAt: Date | null;
  readonly company: string | null;
};

const DISPATCHING_SQL = `p."businessId" = o."businessId" AND p."codOrderId" = o.id AND p.state = 'dispatching'`;

const openShipmentsSql = (among = ''): string => `
  WITH open AS (
    SELECT f.id, line."productVariantId" AS "variantId", line."orderId", sum(sent.quantity)::int AS units
    FROM order_line line
    JOIN order_line_reference sent ON sent."orderLineId" = line.id
    JOIN fulfillment f ON f.id = sent."fulfillmentId"
      AND (f.state = 'Pending' OR f.id = ANY($4::int[]) AND f.state <> 'Cancelled')
    WHERE line."productVariantId" = ANY($3::int[]) ${among}
    GROUP BY f.id, line."productVariantId", line."orderId"
  )
  SELECT open.id::text AS "fulfilmentId", open."variantId"::text AS "variantId", open.units,
    o.id::text AS "codOrderId", o."orderNumber",
    EXISTS (SELECT 1 FROM parcel p WHERE ${DISPATCHING_SQL} AND ${askedByThisDispatchSql('p')}) AS "isBeingSent",
    EXISTS (SELECT 1 FROM parcel p WHERE ${DISPATCHING_SQL} AND NOT ${askedByThisDispatchSql('p')}) AS "isWaitingItsTurn",
    EXISTS (SELECT 1 FROM parcel p
      WHERE p."businessId" = o."businessId" AND p."codOrderId" = o.id AND ${parcelUnsettledSql('p')}) AS "isInDoubt",
    packed."createdAt" AS "packedAt", account.name AS company, origin."locationId"::text AS "originId"
  FROM open
  LEFT JOIN cod_order o ON o."orderId" = open."orderId" AND o."businessId" = $1 AND o."storeId" = ANY($2::bigint[])
  LEFT JOIN LATERAL (
    SELECT p.id, p."createdAt", p."carrierAccountId" FROM parcel p
    WHERE p."businessId" = o."businessId" AND p."codOrderId" = o.id AND p."fulfilmentId" = open.id
    ORDER BY p.id DESC LIMIT 1
  ) packed ON TRUE
  LEFT JOIN carrier_account account ON account."businessId" = o."businessId" AND account.id = packed."carrierAccountId"
  LEFT JOIN parcel_origin origin ON origin."businessId" = o."businessId" AND origin."storeId" = o."storeId"
    AND origin."parcelId" = packed.id
  WHERE open.id = ANY($4::int[]) OR NOT EXISTS (SELECT 1 FROM parcel p
    WHERE ${DISPATCHING_SQL} AND p."trackingNumber" IS NOT NULL AND p."fulfilmentId" = open.id)
  ORDER BY o.id, open.id, open."variantId"`;

const OPEN_SHIPMENTS_SQL = openShipmentsSql();
export const SHIPMENTS_IN_DOUBT_SQL = openShipmentsSql(`AND line."orderId" IN (
      SELECT held."orderId" FROM parcel held WHERE held."businessId" = $1 AND ${parcelUnsettledSql('held')})`);

const parcelOf = ({ originId, packedAt, company }: FlatShipment): PackedParcel | null =>
  packedAt === null || company === null ? null : { originId, packedAt, company };

@Injectable()
export class OpenShipmentsQuery implements OpenShipments {
  constructor(private readonly connection: TransactionalConnection) {}

  ofVariants(...asked: ShipmentsAsked): Promise<readonly OpenShipment[]> {
    return this.read(OPEN_SHIPMENTS_SQL, asked);
  }

  inDoubtOf(...asked: ShipmentsAsked): Promise<readonly OpenShipment[]> {
    return this.read(SHIPMENTS_IN_DOUBT_SQL, asked);
  }

  private async read(
    sql: string,
    [scope, storeIds, variantIds, answeredIds = []]: ShipmentsAsked,
  ): Promise<readonly OpenShipment[]> {
    const rows = await this.connection
      .getRepository(contextOf(scope), FulfillmentLine)
      .query<FlatShipment[]>(sql, [scope.businessId, storeIds, variantIds, answeredIds]);
    return rows.map((row) => ({
      fulfilmentId: row.fulfilmentId,
      variantId: row.variantId,
      units: row.units,
      codOrderId: row.codOrderId,
      orderNumber: row.orderNumber,
      isBeingSent: row.isBeingSent,
      isWaitingItsTurn: row.isWaitingItsTurn,
      isInDoubt: row.isInDoubt,
      parcel: parcelOf(row),
    }));
  }
}
