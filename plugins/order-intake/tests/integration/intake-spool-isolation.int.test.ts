import { randomUUID } from 'node:crypto';
import {
  INTAKE_API_ROUTES,
  type PublicOrderDraftInput,
  publicOrderDraftSchema,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { spoolEntryOf, spoolFieldsOf } from '../../domain/spool';
import { quoteHashOf } from '../../domain/intake-request';
import { CodOrderListRepository } from '../../infrastructure/cod-order-list.repository';
import { holdsOf } from './intake-holds-kit';
import { failIntakeTransactions, rawValkey, replaySpool, resetSpool, spoolOf } from './intake-spool-kit';
import { aQuotedDraft, intakeSuite, signedPost, sql, submit } from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

const APP_ENV = 'test-intake-spool-isolation';
const suite = intakeSuite(987, APP_ENV);
const redis = rawValkey();
const held = {} as { a: string; b: string };
const LIST_LIMIT = 50;

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];
const storeB = (): StoreFixture => suite.fixtures.b.stores[0];

/** A quoted draft of the store's variant from a new device (or `deviceId`), for `phone` when given. */
async function quoted(
  business: BusinessFixture,
  store: StoreFixture,
  overrides: { deviceId?: string; phone?: string } = {},
): Promise<PublicOrderDraftInput> {
  const variantId = store.id === storeA().id ? held.a : held.b;
  const { draft } = await aQuotedDraft(suite.app, business, store, { variantId, deviceId: randomUUID(), ...overrides });
  return draft;
}

/** Submits `draft` to `store` while the intake transaction cannot reach Postgres. */
async function spoolIn(store: StoreFixture, draft: PublicOrderDraftInput): Promise<number> {
  const restore = failIntakeTransactions(suite.app);
  try {
    return (await submit(suite.app, store.id, draft)).status;
  } finally {
    restore();
  }
}

/** The `cod_order` rows of a quote hash, with the business and store each carries. */
const ordersOf = (draft: PublicOrderDraftInput): Promise<{ id: string; businessId: string; storeId: string }[]> =>
  sql(
    suite.app,
    'SELECT id::text AS id, "businessId"::text AS "businessId", "storeId"::text AS "storeId" FROM cod_order WHERE "quoteHash" = $1',
    [quoteHashOf(draft.quoteToken)],
  );

/** The ids the merchant list of `businessId` shows for `storeIds`, read through the list's own repository. */
async function listedIds(businessId: string, storeIds: readonly string[]): Promise<string[]> {
  const ctx = asOperationContext(await suite.app.get(RequestContextService).create({ apiType: 'admin' }));
  const query = { businessId, scope: { allStoreIds: storeIds }, limit: LIST_LIMIT };
  const entries = await suite.app.get(CodOrderListRepository).list(ctx, query);
  return entries.map((entry) => entry.item.id);
}

beforeAll(async () => {
  held.a = await aVariant(suite.app, storeA(), 'Kaftan', 3_500);
  held.b = await aVariant(suite.app, storeB(), 'Melhfa', 4_200);
});

beforeEach(async () => {
  await resetSpool(redis, APP_ENV);
});

afterAll(async () => {
  await resetSpool(redis, APP_ENV);
  redis.disconnect();
});

describe('spool replay across businesses (D3424, ADR 0002)', () => {
  it("replays A's and B's spooled submits each into its own business, store and merchant list", async () => {
    // Arrange
    const inA = await quoted(suite.fixtures.a, storeA());
    const inB = await quoted(suite.fixtures.b, storeB());
    const statuses = [await spoolIn(storeA(), inA), await spoolIn(storeB(), inB)];

    // Act
    const report = await replaySpool(suite.app);

    // Assert
    expect(statuses).toEqual([202, 202]);
    expect(report.replayed).toBe(2);
    const [orderA] = await ordersOf(inA);
    const [orderB] = await ordersOf(inB);
    expect(orderA).toMatchObject({ businessId: suite.fixtures.a.businessId, storeId: storeA().id });
    expect(orderB).toMatchObject({ businessId: suite.fixtures.b.businessId, storeId: storeB().id });
    const listA = await listedIds(suite.fixtures.a.businessId, [storeA().id, storeB().id]);
    const listB = await listedIds(suite.fixtures.b.businessId, [storeA().id, storeB().id]);
    expect(listA).toContain(orderA?.id);
    expect(listA).not.toContain(orderB?.id);
    expect(listB).toContain(orderB?.id);
    expect(listB).not.toContain(orderA?.id);
  });

  it("never places an entry whose business does not own its store: A's business with B's store is dead-lettered", async () => {
    // Arrange
    const draft = await quoted(suite.fixtures.b, storeB());
    const entry = spoolEntryOf({
      scope: { businessId: toBusinessId(suite.fixtures.a.businessId), storeId: toStoreId(storeB().id) },
      draft: publicOrderDraftSchema.parse(draft),
      signals: { client: { ip: null, signer: 'test' }, receivedAt: new Date() },
      screening: { holdReasons: [], signals: [] },
    });
    await redis.xadd(`${APP_ENV}:intake:spool`, '*', ...spoolFieldsOf(entry));

    // Act
    const report = await replaySpool(suite.app);

    // Assert
    expect(report).toMatchObject({ replayed: 0, held: 0, dead: 1 });
    expect(await ordersOf(draft)).toEqual([]);
    expect(await holdsOf(suite.app, quoteHashOf(draft.quoteToken))).toEqual([]);
    expect(await spoolOf(suite.app).length()).toBe(0);
  });

  it("turns the buyer's abandoned checkout converted when the spooled submit is replayed", async () => {
    // Arrange
    const deviceId = randomUUID();
    const phone = '0555333222';
    const form = {
      deviceId,
      stopdesk: false,
      orderClient: { name: 'Amina Buyer', phone, provinceCode: '16', townOns: '1601' },
      orderItems: [{ variantId: held.a, quantity: 1 }],
    };
    const sent = await signedPost(suite.app, { path: INTAKE_API_ROUTES.abandoned, storeId: storeA().id, body: form });
    await spoolIn(storeA(), await quoted(suite.fixtures.a, storeA(), { deviceId, phone }));

    // Act
    await replaySpool(suite.app);

    // Assert
    expect(sent.status).toBe(200);
    const rows = await sql<{ status: string; convertedOrderId: string | null }>(
      suite.app,
      'SELECT status, "convertedOrderId"::text AS "convertedOrderId" FROM abandoned_checkout WHERE "deviceId" = $1',
      [deviceId],
    );
    expect(rows.map(({ status }) => status)).toEqual(['converted']);
    expect(rows[0]?.convertedOrderId).toMatch(/^\d+$/);
  });
});
