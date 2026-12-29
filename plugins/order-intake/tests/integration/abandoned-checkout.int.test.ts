import { randomUUID } from 'node:crypto';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import { INTAKE_API_ROUTES } from '@cod/shared';
import { failureOf, type StoreFixture } from '@cod/testing';
import { ConfigService, RequestContextService } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { AbandonedCheckoutService } from '../../application/abandoned-checkout.service';
import { ABANDONED_PURGE_TASK_ID } from '../../domain/constants';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { ABANDONED_CHECKOUTS, type AbandonedPageView, plantRow } from './abandoned-checkout-kit';
import { CodOrdersKit } from './cod-orders-kit';
import {
  accepted,
  aQuotedDraft,
  intakeSuite,
  type RestAnswer,
  signedFetch,
  signedPost,
  sql,
  submit,
} from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

const suite = intakeSuite(984, 'test-abandoned-checkout', {
  extra: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const PHONE = '0555123456';
const FORBIDDEN = 'FORBIDDEN';
/** No store has this id: snowflakes are far larger. */
const UNKNOWN_STORE_ID = '1';
/** Draining the store bucket takes one send per token. */
const CAP_TIMEOUT_MS = 120_000;
const CAP_BATCH = 50;
/** Ample time for the purge to walk the test businesses. */
const PURGE_BUDGET_MS = 60_000;
const held = {} as { variant: string; bVariant: string };

interface AbandonedRow {
  readonly id: string;
  readonly businessId: string;
  readonly storeId: string;
  readonly customerName: string;
  readonly status: string;
  readonly convertedOrderId: string | null;
}

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];
const storeB = (): StoreFixture => suite.fixtures.b.stores[0];

/** A form of `variantId` from `deviceId` with a valid name, phone, wilaya and commune. */
const aForm = (deviceId: string, variantId: string, name = 'Amina Buyer'): Record<string, unknown> => ({
  deviceId,
  stopdesk: false,
  orderClient: { name, phone: PHONE, provinceCode: '16', townOns: '1601' },
  orderItems: [{ variantId, quantity: 1 }],
});

const send = (store: StoreFixture, body: unknown): Promise<RestAnswer> =>
  signedPost(suite.app, { path: INTAKE_API_ROUTES.abandoned, storeId: store.id, body });

const sendRaw = (store: StoreFixture, body: unknown): Promise<Response> =>
  signedFetch(suite.app, { path: INTAKE_API_ROUTES.abandoned, storeId: store.id, body });

const rowsOf = (deviceId: string): Promise<AbandonedRow[]> =>
  sql<AbandonedRow>(
    suite.app,
    `SELECT id::text AS id, "businessId"::text AS "businessId", "storeId"::text AS "storeId", "customerName", status,
       "convertedOrderId"::text AS "convertedOrderId"
     FROM abandoned_checkout WHERE "deviceId" = $1`,
    [deviceId],
  );

beforeAll(async () => {
  held.variant = await aVariant(suite.app, storeA(), 'Kaftan', 3_500);
  held.bVariant = await aVariant(suite.app, storeB(), 'Melhfa B', 7_777);
});

describe('POST /store/abandoned-checkouts (P3.S4b, D3422)', () => {
  it('re-send updates, not duplicates', async () => {
    // Arrange
    const deviceId = randomUUID();

    // Act
    const first = await send(storeA(), aForm(deviceId, held.variant, 'Amina'));
    const second = await send(storeA(), aForm(deviceId, held.variant, 'Amina Benali'));

    // Assert
    expect(first).toEqual({ status: 200, body: { status: 'abandoned' } });
    expect(second).toEqual(first);
    const rows = await rowsOf(deviceId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ customerName: 'Amina Benali', storeId: storeA().id });
  });

  it('refuses a form without a valid phone or with a commune past the integer range, and keeps a row in the signed store whatever the body names', async () => {
    // Arrange
    const deviceId = randomUUID();
    const invalid = { ...aForm(randomUUID(), held.variant), orderClient: { name: 'X', phone: '12' } };
    const longCommune = {
      ...aForm(randomUUID(), held.variant),
      orderClient: { name: 'X', phone: PHONE, provinceCode: '16', townOns: '99999999999' },
    };
    const foreignIds = {
      ...aForm(deviceId, held.variant),
      storeId: storeB().id,
      businessId: suite.fixtures.b.businessId,
    };

    // Act
    const refused = await send(storeA(), invalid);
    const tooLong = await send(storeA(), longCommune);
    const kept = await send(storeA(), foreignIds);

    // Assert
    expect(refused).toEqual({ status: 400, body: { code: 'abandoned.invalid-body' } });
    expect(tooLong).toEqual(refused);
    expect(kept.status).toBe(200);
    expect(await rowsOf(deviceId)).toEqual([
      expect.objectContaining({ businessId: suite.fixtures.a.businessId, storeId: storeA().id }),
    ]);
  });

  it('placing the order marks it converted', async () => {
    // Arrange
    const deviceId = randomUUID();
    await send(storeA(), aForm(deviceId, held.variant));
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), {
      variantId: held.variant,
      phone: PHONE,
      deviceId,
    });

    // Act
    const order = accepted(await submit(suite.app, storeA().id, draft));
    const resent = await send(storeA(), aForm(deviceId, held.variant, 'Changed Name'));

    // Assert
    const [row] = await rowsOf(deviceId);
    expect(row).toMatchObject({ status: 'converted', convertedOrderId: order.id, customerName: 'Amina Buyer' });
    expect(resent).toEqual({ status: 200, body: { status: 'abandoned' } });
  });

  it('an abandoned send that lands after the order stays converted', async () => {
    // Arrange
    const deviceId = randomUUID();
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), {
      variantId: held.variant,
      phone: PHONE,
      deviceId,
    });

    // Act
    const order = accepted(await submit(suite.app, storeA().id, draft));
    const late = await send(storeA(), aForm(deviceId, held.variant, 'Late Send'));

    // Assert
    expect(late).toEqual({ status: 200, body: { status: 'abandoned' } });
    expect(await rowsOf(deviceId)).toEqual([
      expect.objectContaining({ status: 'converted', convertedOrderId: order.id, customerName: '' }),
    ]);
    const form = await sql(
      suite.app,
      'SELECT "wilayaCode", "communeOns", address, items, fbp FROM abandoned_checkout WHERE "deviceId" = $1',
      [deviceId],
    );
    expect(form).toEqual([{ wilayaCode: '', communeOns: 0, address: null, items: [], fbp: null }]);
  });
});

describe('abandonedCheckouts lists the abandoned rows for merchants (D3419, D3423)', () => {
  it("A's abandoned list never shows B's", async () => {
    // Arrange
    const kit = new CodOrdersKit(suite.app, suite.environment.adminClient);
    const aDevice = randomUUID();
    await send(storeA(), aForm(aDevice, held.variant, 'Buyer of A'));
    await send(storeB(), aForm(randomUUID(), held.bVariant, 'Buyer of B'));
    await kit.signIn(suite.fixtures.a.owner, storeA());

    // Act
    const page = await kit.client.query<AbandonedPageView>(ABANDONED_CHECKOUTS, {});

    // Assert
    const names = page.abandonedCheckouts.items.map((item) => item.customerName);
    const aStores = suite.fixtures.a.stores.map((store) => store.id);
    expect(names).toContain('Buyer of A');
    expect(names).not.toContain('Buyer of B');
    expect(page.abandonedCheckouts.items.every((item) => aStores.includes(item.storeId))).toBe(true);
    expect(await rowsOf(aDevice)).toEqual([expect.objectContaining({ businessId: suite.fixtures.a.businessId })]);
  });

  it('tells what is in each pack of a row, and null for any other line', async () => {
    const kit = new CodOrdersKit(suite.app, suite.environment.adminClient);
    const pack = { variantId: '90', quantity: 1, contents: [{ variantId: '31', quantity: 2 }] };
    const items = [pack, { variantId: held.variant, quantity: 3 }];
    await plantRow(suite.app, storeA(), {
      businessId: suite.fixtures.a.businessId,
      daysAgo: 0,
      name: 'Buyer of a pack',
      items,
    });
    await kit.signIn(suite.fixtures.a.owner, storeA());

    const page = await kit.client.query<AbandonedPageView>(ABANDONED_CHECKOUTS, {});

    const row = page.abandonedCheckouts.items.find(({ customerName }) => customerName === 'Buyer of a pack');
    expect(row?.items).toEqual([pack, { variantId: held.variant, quantity: 3, contents: null }]);
  });

  it("A's admin asking abandonedCheckouts(B's storeId) is refused", async () => {
    // Arrange
    const kit = new CodOrdersKit(suite.app, suite.environment.adminClient);
    await kit.signIn(suite.fixtures.a.owner, storeA());

    // Act
    const foreign = await failureOf(kit.client.query(ABANDONED_CHECKOUTS, { storeId: storeB().id }));
    const unknown = await failureOf(kit.client.query(ABANDONED_CHECKOUTS, { storeId: UNKNOWN_STORE_ID }));

    // Assert
    expect(foreign.codes).toEqual([FORBIDDEN]);
    expect(foreign.data).toBeNull();
    expect(unknown.codes).toEqual([FORBIDDEN]);
  });
});

describe('a member without orders.view-all (D3468)', () => {
  it('a member with orders.view but not orders.view-all gets an empty page', async () => {
    // Arrange
    const kit = new CodOrdersKit(suite.app, suite.environment.adminClient);
    await send(storeA(), aForm(randomUUID(), held.variant, 'Buyer hidden from the member'));
    await kit.signInAsMember(suite.fixtures.a, ['orders.view']);

    // Act
    const page = await kit.client.query<AbandonedPageView>(ABANDONED_CHECKOUTS, { storeId: storeA().id });

    // Assert
    expect(page.abandonedCheckouts).toEqual({ items: [], nextCursor: null });
  });
});

describe('the store-wide abandoned-checkout cap (D3471)', () => {
  it(
    'answers 429 with Retry-After once the store spent its bucket, whatever the device',
    async () => {
      // Arrange: A's second store, so the drained bucket touches no other case. The bucket refills while the sends run,
      // so they go in parallel batches and the first 429 must come well before twice its capacity.
      const store = suite.fixtures.a.stores[1];
      const capacity = RATE_LIMIT_POLICIES['storefront-abandoned-store-all'].capacity;
      const batch = (): Promise<Response[]> =>
        Promise.all(Array.from({ length: CAP_BATCH }, () => sendRaw(store, aForm(randomUUID(), held.variant))));

      // Act
      let sent = 0;
      let over: Response | undefined;
      while (over === undefined && sent < capacity * 2) {
        const answers = await batch();
        sent += answers.length;
        over = answers.find((answer) => answer.status !== 200);
      }

      // Assert
      expect(sent).toBeGreaterThan(capacity);
      expect(over?.status).toBe(429);
      expect(Number(over?.headers.get('retry-after'))).toBeGreaterThan(0);
    },
    CAP_TIMEOUT_MS,
  );
});

describe('the abandoned-checkout purge (D3422)', () => {
  it('the purge removes rows older than 90 days', async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    const oldA = await plantRow(suite.app, storeA(), { businessId: a.businessId, daysAgo: 91 });
    const oldB = await plantRow(suite.app, storeB(), { businessId: b.businessId, daysAgo: 91 });
    const recent = await plantRow(suite.app, storeA(), { businessId: a.businessId, daysAgo: 89 });
    const ctx = await suite.app.get(RequestContextService).create({ apiType: 'admin' });

    // Act
    const now = new Date();
    const run = { now, deadline: new Date(now.getTime() + PURGE_BUDGET_MS), clock: () => new Date() };
    const { deleted } = await suite.app.get(AbandonedCheckoutService).purge(asOperationContext(ctx), run);

    // Assert
    expect(deleted).toBeGreaterThanOrEqual(2);
    expect(await rowsOf(oldA)).toEqual([]);
    expect(await rowsOf(oldB)).toEqual([]);
    expect(await rowsOf(recent)).toHaveLength(1);
    const taskIds = suite.app.get(ConfigService).schedulerOptions.tasks.map((task) => task.id);
    expect(taskIds).toContain(ABANDONED_PURGE_TASK_ID);
  });
});
