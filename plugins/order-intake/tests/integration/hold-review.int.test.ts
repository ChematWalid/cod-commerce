import { randomUUID } from 'node:crypto';
import { type HoldReviewScope, INTAKE_API_ROUTES, toBusinessId, toStoreId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { HoldReview } from '../../application/hold-review';
import { quoteHashOf } from '../../domain/intake-request';
import { asOperationContext, type OperationContext } from '../../domain/ports/operation-context.port';
import { SPAM_GATE, type SpamGate } from '../../domain/spam-gate';
import { ValkeyReplayGuard } from '../../infrastructure/valkey-replay-guard';
import { placedEventsOf } from './intake-holds-kit';
import { accepted, aQuotedDraft, intakeSuite, signedPost, sql, submit } from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

const suite = intakeSuite(979, 'test-hold-review');
const variants = {} as { a: string; a2: string; b: string };

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];
const storeA2 = (): StoreFixture => suite.fixtures.a.stores[1];
const storeB = (): StoreFixture => suite.fixtures.b.stores[0];
const review = (): HoldReview => suite.app.get(HoldReview);

const adminCtx = async (): Promise<OperationContext> =>
  asOperationContext(await suite.app.get(RequestContextService).create({ apiType: 'admin' }));

const scopeOf = (business: BusinessFixture, stores: readonly StoreFixture[]): HoldReviewScope => ({
  businessId: toBusinessId(business.businessId),
  storeIds: stores.map((store) => toStoreId(store.id)),
});

const allOfA = (): HoldReviewScope => scopeOf(suite.fixtures.a, suite.fixtures.a.stores);

/** The next gate verdict holds the submit as a junk phone weighed on `deviceId`. */
const holdNextSubmit = (deviceId: string): void => {
  vi.spyOn(suite.app.get<SpamGate>(SPAM_GATE), 'evaluate').mockResolvedValueOnce({
    verdict: 'hold',
    reasons: [{ code: 'JUNK_PHONE', params: { distinctDigits: 1 } }],
    device: {
      key: deviceId,
      os: 'Android',
      browser: 'Chrome',
      inApp: 'none',
      deviceType: 'mobile',
      submissions24h: 1,
      phones24h: 1,
      wilayas24h: 1,
    },
  });
};

/** A held submit of `variantId` in `store` from `deviceId`: its hold id and the held token's hash. */
async function aHold(
  business: BusinessFixture,
  store: StoreFixture,
  variantId: string,
  deviceId = randomUUID(),
): Promise<{ id: string; quoteHash: string; deviceId: string; draft: unknown }> {
  const { draft } = await aQuotedDraft(suite.app, business, store, { variantId, deviceId, phone: '0555123456' });
  holdNextSubmit(deviceId);
  const answer = accepted(await submit(suite.app, store.id, draft));
  if (answer.track !== null) throw new Error('the submit was not held');
  return { id: answer.id, quoteHash: quoteHashOf(draft.quoteToken), deviceId, draft };
}

const holdRows = (id: string) =>
  sql<{ id: string }>(suite.app, 'SELECT id::text AS id FROM intake_hold WHERE id = $1', [id]);

const numberOf = async (query: string, value: string): Promise<number> =>
  Number((await sql<{ n: string }>(suite.app, query, [value]))[0]?.n ?? 0);

const ordersOfBusiness = (businessId: string): Promise<number> =>
  numberOf('SELECT count(*)::text AS n FROM cod_order WHERE "businessId" = $1', businessId);

const lastNumberOf = (businessId: string): Promise<number> =>
  numberOf('SELECT last::text AS n FROM business_order_sequence WHERE "businessId" = $1', businessId);

const abandonedOf = (deviceId: string) =>
  sql<{ status: string; convertedOrderId: string | null }>(
    suite.app,
    'SELECT status, "convertedOrderId"::text AS "convertedOrderId" FROM abandoned_checkout WHERE "deviceId" = $1',
    [deviceId],
  );

/** An abandoned send of `variantId` from `deviceId` in `store`, as the form posts it before the submit. */
const sendAbandoned = (store: StoreFixture, variantId: string, deviceId: string) =>
  signedPost(suite.app, {
    path: INTAKE_API_ROUTES.abandoned,
    storeId: store.id,
    body: {
      deviceId,
      stopdesk: false,
      orderClient: { name: 'Amina Buyer', phone: '0555123456', provinceCode: '16', townOns: '1601' },
      orderItems: [{ variantId, quantity: 1 }],
    },
  });

beforeAll(async () => {
  variants.a = await aVariant(suite.app, storeA(), 'Kaftan', 3_500);
  variants.a2 = await aVariant(suite.app, storeA2(), 'Burnous', 6_000);
  variants.b = await aVariant(suite.app, storeB(), 'Melhfa', 4_200);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('hold review: list and find (D4500)', () => {
  it('lists the held submits of the caller stores newest first, with reasons, params and device', async () => {
    // Arrange
    const older = await aHold(suite.fixtures.a, storeA(), variants.a);
    const newer = await aHold(suite.fixtures.a, storeA2(), variants.a2);
    const ctx = await adminCtx();

    // Act
    const page = await review().list(ctx, allOfA(), { limit: 2 });
    const next = await review().list(ctx, allOfA(), { limit: 50, afterId: newer.id });
    const byDevice = await review().list(ctx, allOfA(), { limit: 50, deviceKey: older.deviceId });
    const found = await review().find(ctx, allOfA(), older.id);

    // Assert
    expect(page.map((hold) => hold.id)).toEqual([newer.id, older.id]);
    expect(next.map((hold) => hold.id)).toContain(older.id);
    expect(next.map((hold) => hold.id)).not.toContain(newer.id);
    expect(byDevice.map((hold) => hold.id)).toEqual([older.id]);
    expect(found).toMatchObject({
      id: older.id,
      storeId: storeA().id,
      reasons: [{ code: 'JUNK_PHONE', params: { distinctDigits: 1 } }],
      device: { key: older.deviceId, os: 'Android' },
      draft: { orderClient: { phone: '+213555123456' } },
    });
    expect(found?.draft).not.toHaveProperty('turnstileToken');
  });

  it('a caller limited to one store never sees a hold of another store of its business', async () => {
    // Arrange
    const hold = await aHold(suite.fixtures.a, storeA(), variants.a);
    const ctx = await adminCtx();
    const limited = scopeOf(suite.fixtures.a, [storeA2()]);

    // Act
    const listed = await review().list(ctx, limited, { limit: 100 });
    const found = await review().find(ctx, limited, hold.id);
    const released = await review().release(ctx, limited, hold.id);
    const discarded = await review().discard(ctx, limited, hold.id);

    // Assert
    expect(listed.map((row) => row.id)).not.toContain(hold.id);
    expect(found).toBeNull();
    expect(released).toEqual({ kind: 'not_found' });
    expect(discarded).toBe(false);
    expect(await holdRows(hold.id)).toHaveLength(1);
  });

  it("business B can neither see, release nor discard A's hold: it reads as unknown (ADR 0002)", async () => {
    // Arrange
    const hold = await aHold(suite.fixtures.a, storeA(), variants.a);
    const ctx = await adminCtx();
    const asB = scopeOf(suite.fixtures.b, suite.fixtures.b.stores);
    const forgedB = { ...asB, storeIds: [toStoreId(storeA().id)] };

    // Act
    const listed = await review().list(ctx, asB, { limit: 100 });
    const results = await Promise.all([
      review().find(ctx, asB, hold.id),
      review().find(ctx, forgedB, hold.id),
      review().release(ctx, asB, hold.id),
      review().release(ctx, forgedB, hold.id),
      review().discard(ctx, asB, hold.id),
      review().discard(ctx, forgedB, hold.id),
    ]);

    // Assert
    expect(listed.map((row) => row.id)).not.toContain(hold.id);
    expect(results).toEqual([null, null, { kind: 'not_found' }, { kind: 'not_found' }, false, false]);
    expect(await holdRows(hold.id)).toHaveLength(1);
    expect(await ordersOfBusiness(suite.fixtures.b.businessId)).toBe(0);
  });
});

describe('hold review: release (D4507)', () => {
  it('places a pending order with the next business number, order.placed, and the abandoned row converted', async () => {
    // Arrange
    const deviceId = randomUUID();
    await sendAbandoned(storeA(), variants.a, deviceId);
    const hold = await aHold(suite.fixtures.a, storeA(), variants.a, deviceId);
    const businessId = suite.fixtures.a.businessId;
    const before = { last: await lastNumberOf(businessId), events: await placedEventsOf(suite.app, businessId) };

    // Act
    const result = await review().release(await adminCtx(), allOfA(), hold.id);

    // Assert
    if (result.kind !== 'released') throw new Error(`release answered ${result.kind}`);
    expect(Number(result.orderNumber.replace('#', ''))).toBe(before.last + 1);
    const [order] = await sql<{ status: string; orderNumber: string; quoteHash: string; storeId: string }>(
      suite.app,
      'SELECT status, "orderNumber", "quoteHash", "storeId"::text AS "storeId" FROM cod_order WHERE id = $1',
      [result.codOrderId],
    );
    expect(order).toMatchObject({ status: 'Pending', orderNumber: result.orderNumber, storeId: storeA().id });
    expect(order?.quoteHash).toBe(hold.quoteHash);
    expect(await placedEventsOf(suite.app, businessId)).toBe(before.events + 1);
    expect(await holdRows(hold.id)).toEqual([]);
    expect(await abandonedOf(deviceId)).toEqual([{ status: 'converted', convertedOrderId: result.codOrderId }]);
    expect(await suite.app.get(ValkeyReplayGuard).peek(hold.quoteHash)).toBe(`order:${result.codOrderId}`);
  });

  it('the held token re-submitted after a release and a replay-cache miss answers the order, never a second one', async () => {
    // Arrange
    const hold = await aHold(suite.fixtures.a, storeA(), variants.a);
    const businessId = suite.fixtures.a.businessId;
    const result = await review().release(await adminCtx(), allOfA(), hold.id);
    if (result.kind !== 'released') throw new Error(`release answered ${result.kind}`);
    vi.spyOn(suite.app.get(ValkeyReplayGuard), 'peek').mockResolvedValue(null);

    // Act
    const again = accepted(await submit(suite.app, storeA().id, hold.draft));

    // Assert
    expect(again).toMatchObject({ id: result.codOrderId, track: result.orderNumber });
    expect(await numberOf('SELECT count(*)::text AS n FROM cod_order WHERE "quoteHash" = $1', hold.quoteHash)).toBe(1);
    expect(await lastNumberOf(businessId)).toBe(Number(result.orderNumber.replace('#', '')));
  });

  it('two concurrent releases of one hold place exactly one order', async () => {
    // Arrange
    const hold = await aHold(suite.fixtures.a, storeA(), variants.a);
    const businessId = suite.fixtures.a.businessId;
    const before = { orders: await ordersOfBusiness(businessId), last: await lastNumberOf(businessId) };
    const ctx = await adminCtx();

    // Act
    const results = await Promise.all([
      review().release(ctx, allOfA(), hold.id),
      review().release(ctx, allOfA(), hold.id),
    ]);

    // Assert
    const kinds = results.map((result) => result.kind).sort();
    expect(kinds[1]).toBe('released');
    expect(['already_handled', 'not_found']).toContain(kinds[0]);
    expect(await ordersOfBusiness(businessId)).toBe(before.orders + 1);
    expect(await lastNumberOf(businessId)).toBe(before.last + 1);
  });

  it('a hold whose line is no longer sold answers unavailable, spends no number and stays held', async () => {
    // Arrange
    const variantId = await aVariant(suite.app, storeA(), 'Retired gandoura', 2_000);
    const hold = await aHold(suite.fixtures.a, storeA(), variantId);
    await sql(suite.app, 'UPDATE product_variant SET enabled = false WHERE id = $1', [variantId]);
    const businessId = suite.fixtures.a.businessId;
    const before = await lastNumberOf(businessId);

    // Act
    const result = await review().release(await adminCtx(), allOfA(), hold.id);

    // Assert
    expect(result).toEqual({ kind: 'unavailable', reason: 'cart_unavailable' });
    expect(await holdRows(hold.id)).toHaveLength(1);
    expect(await lastNumberOf(businessId)).toBe(before);
  });
});

describe('hold review: discard (D4509)', () => {
  it('deletes the hold and reopens its on-hold abandoned row; a second discard finds nothing', async () => {
    // Arrange
    const deviceId = randomUUID();
    await sendAbandoned(storeA(), variants.a, deviceId);
    const hold = await aHold(suite.fixtures.a, storeA(), variants.a, deviceId);
    const ctx = await adminCtx();

    // Act
    const first = await review().discard(ctx, allOfA(), hold.id);
    const second = await review().discard(ctx, allOfA(), hold.id);

    // Assert
    expect([first, second]).toEqual([true, false]);
    expect(await holdRows(hold.id)).toEqual([]);
    expect(await abandonedOf(deviceId)).toEqual([{ status: 'abandoned', convertedOrderId: null }]);
  });

  it("keeps the buyer's abandoned row on hold while another hold of the same device and phone remains", async () => {
    // Arrange
    const deviceId = randomUUID();
    await sendAbandoned(storeA(), variants.a, deviceId);
    const first = await aHold(suite.fixtures.a, storeA(), variants.a, deviceId);
    const second = await aHold(suite.fixtures.a, storeA(), variants.a, deviceId);
    const ctx = await adminCtx();

    // Act
    await review().discard(ctx, allOfA(), first.id);
    const whileHeld = await abandonedOf(deviceId);
    await review().discard(ctx, allOfA(), second.id);

    // Assert
    expect(whileHeld).toEqual([{ status: 'on_hold', convertedOrderId: null }]);
    expect(await abandonedOf(deviceId)).toEqual([{ status: 'abandoned', convertedOrderId: null }]);
  });
});
