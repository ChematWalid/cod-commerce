import { randomUUID } from 'node:crypto';
import { asOperationContext, VisitorFlushService } from '@cod/plugin-order-intake';
import { INTAKE_API_ROUTES, type PublicOrderAccepted } from '@cod/shared';
import type { INestApplicationContext } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';
import gql from 'graphql-tag';
import type { RawResponse } from '../e2e/support/signed-request';
import type { IntakeBusiness, IntakeWorldPorts, sqlOf } from './intake-world';

/*
 * The Admin API documents, the SQL reads and the abandoned and visitor calls of the P3 intake isolation file (`p3-intake-isolation.e2e.test.ts`),
 * kept apart so the file stays within the size limit.
 */

/** Store creation needs every platform language offered (as in the P3 storefront isolation file). */
export const UPDATE_GLOBAL_LANGUAGES = gql`
  mutation {
    updateGlobalSettings(input: { availableLanguages: [ar, fr, en] }) {
      ... on GlobalSettings {
        id
      }
    }
  }
`;

export const COD_ORDERS = gql`
  query ($storeId: String) {
    codOrders(storeId: $storeId, first: 100) {
      items {
        id
        storeId
        status
        orderNumber
      }
    }
  }
`;

export const ABANDONED_CHECKOUTS = gql`
  query ($storeId: String) {
    abandonedCheckouts(storeId: $storeId, first: 100) {
      items {
        storeId
        customerName
      }
    }
  }
`;

export const LIVE_SNAPSHOT = gql`
  query ($storeId: String) {
    liveSnapshot(storeId: $storeId) {
      visitors
    }
  }
`;

export interface LiveSnapshotAnswer {
  readonly liveSnapshot: { readonly visitors: number };
}

export interface AbandonedCheckoutsAnswer {
  readonly abandonedCheckouts: { readonly items: readonly { storeId: string; customerName: string }[] };
}

export interface CodOrdersAnswer {
  readonly codOrders: { readonly items: readonly { id: string; storeId: string; status: string }[] };
}

/** The GraphQL error codes of a call that must fail. */
export async function errorCodesOf(call: Promise<unknown>): Promise<readonly string[]> {
  const rejection = await call.then(
    () => ({ response: { errors: [{ extensions: { code: 'SUCCEEDED' } }] } }),
    (error: unknown) => error as { response?: { errors?: { extensions?: { code?: string } }[] } },
  );
  return (rejection.response?.errors ?? []).map((entry) => entry.extensions?.code ?? 'NO_CODE');
}

/** One visitor call: the signed business, the route, the business its body names, and the device. */
export interface VisitSpec {
  readonly signedFor: IntakeBusiness;
  readonly route: 'visitorsTrack' | 'liveBeacon';
  readonly bodyNames: IntakeBusiness;
  readonly deviceId?: string;
}

/** A page view (`track`) or beacon: the signature decides the store, never the store the body names (D3401). */
export function visitOf(ports: IntakeWorldPorts, spec: VisitSpec): Promise<RawResponse> {
  const { signedFor, route, bodyNames, deviceId = randomUUID() } = spec;
  return ports.send({
    path: INTAKE_API_ROUTES[route],
    method: 'POST',
    signing: { kind: 'signed', storeId: signedFor.storeId },
    body: { deviceId, path: '/', storeId: bodyNames.storeId, businessId: bodyNames.businessId },
  });
}

/** The flushed `visitor_event` and `visitor_session` rows of `deviceId`, as business and store. */
export const VISITOR_ROWS_SQL = `SELECT "businessId"::text AS "businessId", "storeId"::text AS "storeId"
  FROM visitor_event WHERE "deviceId" = $1
  UNION ALL SELECT "businessId"::text, "storeId"::text FROM visitor_session WHERE "deviceId" = $1`;

/** A business's per-status order counters. */
export const COUNTERS_SQL = 'SELECT status, count FROM order_counter WHERE "businessId" = $1 ORDER BY status';

/** How many intakes a business holds. */
export const HOLDS_SQL = 'SELECT count(*)::int AS n FROM intake_hold WHERE "businessId" = $1';

/** An abandoned checkout of a new device signed for `business`, for `name` and `phone` (D3422). */
export function abandonedOf(
  ports: IntakeWorldPorts,
  business: IntakeBusiness,
  name: string,
  phone: string,
): Promise<RawResponse> {
  return ports.send({
    path: INTAKE_API_ROUTES.abandoned,
    method: 'POST',
    signing: { kind: 'signed', storeId: business.storeId },
    body: {
      deviceId: randomUUID(),
      stopdesk: false,
      orderClient: { name, phone, provinceCode: '16', townOns: '1601' },
      orderItems: [{ variantId: business.variantId, quantity: 1 }],
    },
  });
}

/** Runs the beacon flush once, as its scheduled task does every 30 seconds (D3417). */
export async function flushVisits(app: INestApplicationContext): Promise<void> {
  const ctx = await app.get(RequestContextService).create({ apiType: 'admin' });
  await app.get(VisitorFlushService).flush(asOperationContext(ctx), new Date());
}

export interface UncountedHolds {
  readonly ordersHeld: number;
  readonly heldElsewhere: number;
  readonly levelsMoved: number;
}

export async function uncountedHoldsOf(
  sql: ReturnType<typeof sqlOf>,
  orders: readonly PublicOrderAccepted[],
): Promise<UncountedHolds | undefined> {
  const [holds] = await sql<UncountedHolds>(
    `SELECT count(DISTINCT co.id) FILTER (WHERE m.type = 'ALLOCATION' AND m.quantity = l.quantity)::int AS "ordersHeld",
            count(*) FILTER (WHERE m."stockLocationId" <> s."stockLocationId")::int AS "heldElsewhere",
            count(*) FILTER (WHERE level."stockOnHand" <> 0 OR level."stockAllocated" <> 0)::int AS "levelsMoved"
     FROM cod_order co
     JOIN store s ON s.id = co."storeId"
     JOIN order_line l ON l."orderId" = co."orderId"
     JOIN stock_movement m ON m."orderLineId" = l.id
     JOIN stock_level level ON level."productVariantId" = l."productVariantId"
     WHERE co.id = ANY($1::bigint[])`,
    [orders.map((order) => order.id)],
  );
  return holds;
}
