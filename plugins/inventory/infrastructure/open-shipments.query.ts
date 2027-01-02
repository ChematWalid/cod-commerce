import { askedByThisDispatchSql, parcelUnsettledSql } from '@cod/plugin-carriers';
import { UNFINISHED_ORDER_STATES } from '@cod/shared';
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

const ORDER_OF_STORES_SQL = `o."businessId" = $1 AND o."storeId" = ANY($2::bigint[])`;

const OPEN_SHIPMENTS_SQL = `
  WITH reached AS (
    SELECT o.id, o."orderId" FROM cod_order o WHERE ${ORDER_OF_STORES_SQL} AND o.status = ANY($5::text[])
    UNION
    SELECT o.id, o."orderId"
    FROM order_line_reference sent
    JOIN order_line line ON line.id = sent."orderLineId"
    JOIN cod_order o ON o."orderId" = line."orderId" AND ${ORDER_OF_STORES_SQL}
    WHERE sent."fulfillmentId" = ANY($4::int[])
  ), open AS (
    SELECT f.id, line."productVariantId" AS "variantId", reached.id AS "codOrderId", sum(sent.quantity)::int AS units
    FROM reached
    JOIN order_line line ON line."orderId" = reached."orderId" AND line."productVariantId" = ANY($3::int[])
    JOIN order_line_reference sent ON sent."orderLineId" = line.id
    JOIN fulfillment f ON f.id = sent."fulfillmentId"
      AND (f.state = 'Pending' OR f.id = ANY($4::int[]) AND f.state <> 'Cancelled')
    GROUP BY f.id, line."productVariantId", reached.id
  )
  SELECT open.id::text AS "fulfilmentId", open."variantId"::text AS "variantId", open.units,
    o.id::text AS "codOrderId", o."orderNumber",
    EXISTS (SELECT 1 FROM parcel p WHERE ${DISPATCHING_SQL} AND ${askedByThisDispatchSql('p')}) AS "isBeingSent",
    EXISTS (SELECT 1 FROM parcel p WHERE ${DISPATCHING_SQL} AND NOT ${askedByThisDispatchSql('p')}) AS "isWaitingItsTurn",
    EXISTS (SELECT 1 FROM parcel p
      WHERE p."businessId" = o."businessId" AND p."codOrderId" = o.id AND ${parcelUnsettledSql('p')}) AS "isInDoubt",
    packed."createdAt" AS "packedAt", account.name AS company, origin."locationId"::text AS "originId"
  FROM open
  JOIN cod_order o ON o."businessId" = $1 AND o.id = open."codOrderId"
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

export const openShipmentsStatement = (
  ...[scope, storeIds, variantIds, answeredIds = []]: ShipmentsAsked
): [string, unknown[]] => [
  OPEN_SHIPMENTS_SQL,
  [scope.businessId, storeIds, variantIds, answeredIds, UNFINISHED_ORDER_STATES],
];

const parcelOf = ({ originId, packedAt, company }: FlatShipment): PackedParcel | null =>
  packedAt === null || company === null ? null : { originId, packedAt, company };

@Injectable()
export class OpenShipmentsQuery implements OpenShipments {
  constructor(private readonly connection: TransactionalConnection) {}

  async openOrAnswered(...asked: ShipmentsAsked): Promise<readonly OpenShipment[]> {
    const rows = await this.connection
      .getRepository(contextOf(asked[0]), FulfillmentLine)
      .query<FlatShipment[]>(...openShipmentsStatement(...asked));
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
