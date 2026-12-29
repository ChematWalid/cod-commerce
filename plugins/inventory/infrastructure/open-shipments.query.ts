import { askedByThisDispatchSql, parcelUnsettledSql } from '@cod/plugin-carriers';
import { Injectable } from '@nestjs/common';
import { FulfillmentLine, TransactionalConnection } from '@vendure/core';
import type { OpenShipment } from '../domain/open-shipment';
import type { OpenShipments, StockCaller } from '../domain/ports/stock-desk.port';
import { contextOf } from './scope-context';

const DISPATCHING_SQL = `p."businessId" = o."businessId" AND p."codOrderId" = o.id AND p.state = 'dispatching'`;

const OPEN_SHIPMENTS_SQL = `
  SELECT DISTINCT o.id AS "id", o.id::text AS "codOrderId", o."orderNumber",
    EXISTS (SELECT 1 FROM parcel p WHERE ${DISPATCHING_SQL} AND ${askedByThisDispatchSql('p')}) AS "isBeingSent",
    EXISTS (SELECT 1 FROM parcel p WHERE ${DISPATCHING_SQL} AND NOT ${askedByThisDispatchSql('p')}) AS "isWaitingItsTurn",
    EXISTS (SELECT 1 FROM parcel p
      WHERE p."businessId" = o."businessId" AND p."codOrderId" = o.id AND ${parcelUnsettledSql('p')}) AS "isInDoubt"
  FROM order_line line
  JOIN order_line_reference sent ON sent."orderLineId" = line.id
  JOIN fulfillment f ON f.id = sent."fulfillmentId" AND f.state = 'Pending'
  LEFT JOIN cod_order o ON o."orderId" = line."orderId" AND o."businessId" = $2 AND o."storeId" = $3
  WHERE line."productVariantId" = ANY($1::int[])
    AND NOT EXISTS (SELECT 1 FROM parcel p
      WHERE ${DISPATCHING_SQL} AND p."trackingNumber" IS NOT NULL AND p."fulfilmentId" = f.id)
  ORDER BY o.id`;

@Injectable()
export class OpenShipmentsQuery implements OpenShipments {
  constructor(private readonly connection: TransactionalConnection) {}

  async ofVariants({ scope, storeId }: StockCaller, variantIds: readonly string[]): Promise<readonly OpenShipment[]> {
    const rows = await this.connection
      .getRepository(contextOf(scope), FulfillmentLine)
      .query<OpenShipment[]>(OPEN_SHIPMENTS_SQL, [variantIds, scope.businessId, storeId]);
    return rows.map(({ codOrderId, orderNumber, isBeingSent, isWaitingItsTurn, isInDoubt }) => ({
      codOrderId,
      orderNumber,
      isBeingSent,
      isWaitingItsTurn,
      isInDoubt,
    }));
  }
}
