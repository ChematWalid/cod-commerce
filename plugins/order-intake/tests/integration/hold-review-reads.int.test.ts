import { randomUUID } from 'node:crypto';
import { type HoldReviewScope, toBusinessId, toStoreId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { HoldReview } from '../../application/hold-review';
import { asOperationContext, type OperationContext } from '../../domain/ports/operation-context.port';
import { SPAM_GATE, type SpamGate } from '../../domain/spam-gate';
import { accepted, aQuotedDraft, intakeSuite, sql, submit } from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

const suite = intakeSuite(978, 'test-hold-review-reads');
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

interface Buyer {
  readonly name: string;
  readonly phone: string;
}

/** A submit of `variantId` in `store` by `buyer` from `deviceId`, held by the gate as a junk phone; its hold id. */
async function aHold(
  business: BusinessFixture,
  store: StoreFixture,
  variantId: string,
  spec: { readonly deviceId: string; readonly buyer: Buyer },
): Promise<string> {
  const { draft } = await aQuotedDraft(suite.app, business, store, {
    variantId,
    deviceId: spec.deviceId,
    phone: spec.buyer.phone,
  });
  vi.spyOn(suite.app.get<SpamGate>(SPAM_GATE), 'evaluate').mockResolvedValueOnce({
    verdict: 'hold',
    reasons: [{ code: 'JUNK_PHONE', params: { distinctDigits: 1 } }],
    device: null,
  });
  const body = { ...draft, orderClient: { ...draft.orderClient, name: spec.buyer.name } };
  const answer = accepted(await submit(suite.app, store.id, body));
  if (answer.track !== null) throw new Error('the submit was not held');
  return answer.id;
}

const device = { one: randomUUID(), two: randomUUID(), b: randomUUID() };
const holds = {} as { first: string; second: string; third: string; inB: string };

beforeAll(async () => {
  variants.a = await aVariant(suite.app, storeA(), 'Kaftan', 3_500);
  variants.a2 = await aVariant(suite.app, storeA2(), 'Burnous', 6_000);
  variants.b = await aVariant(suite.app, storeB(), 'Melhfa', 4_200);
  const zahra = { name: 'Zahra Benali', phone: '0661234567' };
  holds.first = await aHold(suite.fixtures.a, storeA(), variants.a, { deviceId: device.one, buyer: zahra });
  holds.second = await aHold(suite.fixtures.a, storeA2(), variants.a2, {
    deviceId: device.one,
    buyer: { name: 'Karim 100%_x', phone: '0770111222' },
  });
  holds.third = await aHold(suite.fixtures.a, storeA(), variants.a, {
    deviceId: device.two,
    buyer: { name: 'Nadia', phone: '0555987654' },
  });
  holds.inB = await aHold(suite.fixtures.b, storeB(), variants.b, { deviceId: device.one, buyer: zahra });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('hold review reads: search and filters on the server (#491)', () => {
  it('finds a buyer by part of the name, any case, and a phone only for a caller who may see phones', async () => {
    // Arrange
    const ctx = await adminCtx();
    const allOfA = scopeOf(suite.fixtures.a, suite.fixtures.a.stores);

    // Act
    const byName = await review().list(ctx, allOfA, { limit: 50, search: 'zAHRa' });
    const byPhoneMasked = await review().list(ctx, allOfA, { limit: 50, search: '0661 23' });
    const byPhone = await review().list(ctx, allOfA, { limit: 50, search: '+213 661 23', searchPhones: true });

    // Assert
    expect(byName.map((hold) => hold.id)).toEqual([holds.first]);
    expect(byPhoneMasked).toEqual([]);
    expect(byPhone.map((hold) => hold.id)).toEqual([holds.first]);
  });

  it('reads % and _ in a search as themselves, not as wildcards', async () => {
    // Act
    const found = await review().list(await adminCtx(), scopeOf(suite.fixtures.a, suite.fixtures.a.stores), {
      limit: 50,
      search: '100%_',
    });

    // Assert
    expect(found.map((hold) => hold.id)).toEqual([holds.second]);
  });

  it('filters by reason and device', async () => {
    // Arrange
    const ctx = await adminCtx();
    const allOfA = scopeOf(suite.fixtures.a, suite.fixtures.a.stores);

    // Act
    const junk = await review().list(ctx, allOfA, { limit: 50, reason: 'JUNK_PHONE', deviceKey: device.one });
    const test = await review().list(ctx, allOfA, { limit: 50, reason: 'TEST_ORDER' });

    // Assert
    expect(junk.map((hold) => hold.id)).toEqual([holds.second, holds.first]);
    expect(test).toEqual([]);
  });
});

describe('hold review reads: devices and counts', () => {
  it("groups A's holds by device, newest first, with counts and the newest hold; never B's", async () => {
    // Arrange
    const ctx = await adminCtx();
    const allOfA = scopeOf(suite.fixtures.a, suite.fixtures.a.stores);

    // Act
    const page = await review().devices(ctx, allOfA, { limit: 1 });
    const next = await review().devices(ctx, allOfA, { limit: 10, afterId: page[0]?.latest.id });

    // Assert
    expect(page.map((group) => [group.deviceKey, group.heldCount, group.latest.id])).toEqual([
      [device.two, 1, holds.third],
    ]);
    expect(next.map((group) => [group.deviceKey, group.heldCount, group.latest.id])).toEqual([
      [device.one, 2, holds.second],
    ]);
  });

  it("counts each store's holds for the caller's stores only", async () => {
    // Arrange
    const ctx = await adminCtx();

    // Act
    const allOfA = await review().counts(ctx, scopeOf(suite.fixtures.a, suite.fixtures.a.stores));
    const oneStore = await review().counts(ctx, scopeOf(suite.fixtures.a, [storeA2()]));
    const forgedB = await review().counts(ctx, {
      ...scopeOf(suite.fixtures.b, []),
      storeIds: [toStoreId(storeA().id)],
    });

    // Assert
    expect([...allOfA].sort((x, y) => x.storeId.localeCompare(y.storeId))).toEqual(
      [
        { storeId: storeA().id, heldCount: 2 },
        { storeId: storeA2().id, heldCount: 1 },
      ].sort((x, y) => x.storeId.localeCompare(y.storeId)),
    );
    expect(oneStore).toEqual([{ storeId: storeA2().id, heldCount: 1 }]);
    expect(forgedB).toEqual([]);
  });
});

describe('hold review: expired holds', () => {
  const allOfA = (): HoldReviewScope => scopeOf(suite.fixtures.a, suite.fixtures.a.stores);

  it('an expired hold is neither listed, counted, found nor released', async () => {
    // Arrange
    const hold = { id: '', deviceId: randomUUID() };
    hold.id = await aHold(suite.fixtures.a, storeA(), variants.a, {
      deviceId: hold.deviceId,
      buyer: { name: 'Expired Buyer', phone: '0555000999' },
    });
    await sql(suite.app, `UPDATE intake_hold SET "expiresAt" = now() - interval '1 minute' WHERE id = $1`, [hold.id]);
    const ctx = await adminCtx();

    // Act
    const listed = await review().list(ctx, allOfA(), { limit: 100, deviceKey: hold.deviceId });
    const devices = await review().devices(ctx, allOfA(), { limit: 100 });
    const counts = await review().counts(ctx, allOfA());
    const found = await review().find(ctx, allOfA(), hold.id);
    const released = await review().release(ctx, allOfA(), hold.id);

    // Assert
    expect(listed).toEqual([]);
    expect(devices.map((device) => device.deviceKey)).not.toContain(hold.deviceId);
    const countedA = counts.find((count) => count.storeId === storeA().id)?.heldCount ?? 0;
    const liveA = (
      await sql<{ n: number }>(
        suite.app,
        'SELECT count(*)::int AS n FROM intake_hold WHERE "storeId" = $1 AND "expiresAt" > now()',
        [storeA().id],
      )
    )[0]?.n;
    expect(countedA).toBe(liveA);
    expect(found).toBeNull();
    expect(released).toEqual({ kind: 'not_found' });
    expect(await sql(suite.app, 'SELECT id FROM intake_hold WHERE id = $1', [hold.id])).toHaveLength(1);
  });
});
