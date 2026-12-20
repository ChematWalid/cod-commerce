import { type OutboxDelivery, OutboxConsumerRegistry } from '@cod/plugin-platform-outbox';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { type SpamBlockReason, toBusinessId } from '@cod/shared';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { Caller, Exchange } from './http';
import { acceptedOf, type IntakeBusiness } from './intake-world';
import { untilHolds } from './poll';
import { restAs, type SpamBusiness, type SpamSuite, submitFrom } from './spam-world';

/**
 * The world of the P4.S7 customers files: the spam world (businesses A and B, two stores each, members limited to one
 * store) with real storefront orders, whose `cod_customer` rows the outbox projection writes. Nothing is planted by
 * SQL except a state no endpoint reaches yet (a shipped order, P5).
 */

/** The projection's outbox consumer name (customers' `CUSTOMER_PROJECTION_CONSUMER`). */
const PROJECTION_CONSUMER = 'customers-projection';

/** How long a projection delivery may take to land after its order or ban committed. */
export const PROJECTION_WAIT_MS = 60_000;

/** A customer row as the tests read it. */
export interface CustomerRow {
  readonly id: string;
  readonly ordersCount: number;
  readonly canceledCount: number;
  readonly storeIds: readonly string[];
  readonly isBanned: boolean;
  readonly banReason: SpamBlockReason | null;
}

/** The E.164 form of an Algerian national mobile (`0661…` → `+213661…`). */
export const e164Of = (national: string): string => `+213${national.slice(1)}`;

/** A placed storefront order on `phone` in `store` from a fresh device; its order id. */
export async function placeOn(world: SpamSuite, store: IntakeBusiness, phone: string): Promise<string> {
  return acceptedOf(await submitFrom(world, store, { phone })).id;
}

/** The business's customer row of `phoneE164`, or undefined while there is none. */
export async function customerRowOf(
  world: SpamSuite,
  business: SpamBusiness,
  phoneE164: string,
): Promise<CustomerRow | undefined> {
  const [row] = await world.sql<CustomerRow>(
    `SELECT id::text AS id, "ordersCount", "canceledCount", "storeIds"::text[] AS "storeIds", "isBanned", "banReason"
       FROM cod_customer WHERE "businessId" = $1 AND "phoneE164" = $2`,
    [business.businessId, phoneE164],
  );
  return row;
}

/** The customer row of `phoneE164` once `holds` is true of it (the projection is asynchronous). */
export function customerOnce(
  world: SpamSuite,
  business: SpamBusiness,
  phoneE164: string,
  holds: (row: CustomerRow) => boolean,
): Promise<CustomerRow> {
  const read = async (): Promise<CustomerRow | undefined> => {
    const row = await customerRowOf(world, business, phoneE164);
    return row !== undefined && holds(row) ? row : undefined;
  };
  const describe = async (): Promise<string> => JSON.stringify(await customerRowOf(world, business, phoneE164));
  return untilHolds(`the customer of business ${business.label}`, read, PROJECTION_WAIT_MS, describe);
}

/** A customers REST call as `caller`, with `business`'s first store as the active channel. */
export function customersCall(
  world: SpamSuite,
  caller: Caller,
  business: SpamBusiness,
  request: { readonly method: 'GET' | 'PATCH' | 'POST'; readonly path: string; readonly body?: unknown },
): Promise<Exchange> {
  return restAs(world, caller, business.stores[0], request);
}

/** The `cod_order` statuses of `ids`, by id. */
export async function statusesOf(world: SpamSuite, ids: readonly string[]): Promise<Record<string, string>> {
  const rows = await world.sql<{ id: string; status: string }>(
    'SELECT id::text AS id, status FROM cod_order WHERE id = ANY($1::bigint[])',
    [ids],
  );
  return Object.fromEntries(rows.map((row) => [row.id, row.status]));
}

/** The `code` of an error body. */
export const codeOf = (answer: Exchange): unknown => (answer.body as { code?: unknown } | null)?.code;

/** An outbox event as a delivery reads it. */
type EventRow = Omit<OutboxDelivery, 'consumer' | 'idempotencyKey' | 'attempt'>;

/**
 * Delivers the business's `index`-th `topic` event (oldest first) to the projection once more, as a late retry of
 * the outbox would: the real registered consumer, in a transaction of its own.
 */
export async function redeliver(world: SpamSuite, business: SpamBusiness, topic: string, index = 0): Promise<void> {
  const events = await world.sql<EventRow>(
    `SELECT id::text AS "outboxId", "createdAt"::text AS "createdAt", "businessId"::text AS "businessId",
            "storeId"::text AS "storeId", topic, "aggregateId"::text AS "aggregateId", payload
       FROM outbox_event WHERE "businessId" = $1 AND topic = $2 ORDER BY "createdAt", id`,
    [business.businessId, topic],
  );
  const event = events[index];
  if (event === undefined) throw new Error(`business ${business.label} has no ${topic} event #${String(index)}`);
  const { app } = world.server;
  const consumer = app.get(OutboxConsumerRegistry).get(PROJECTION_CONSUMER);
  const delivery: OutboxDelivery = {
    ...event,
    createdAt: new Date(event.createdAt).toISOString(),
    consumer: PROJECTION_CONSUMER,
    idempotencyKey: `${event.outboxId}:${PROJECTION_CONSUMER}`,
    attempt: 2,
  };
  const ctx = await app.get(RequestContextService).create({ apiType: 'admin' });
  await app
    .get(TransactionalConnection)
    .withTransaction(ctx, (tx) =>
      consumer.handle(delivery, new RequestTenantScope(tx, toBusinessId(business.businessId))),
    );
}
