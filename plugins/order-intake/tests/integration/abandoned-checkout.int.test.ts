import { randomUUID } from 'node:crypto';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { INTAKE_API_ROUTES } from '@cod/shared';
import { failureOf, type StoreFixture } from '@cod/testing';
import { ConfigService, RequestContextService } from '@vendure/core';
import gql from 'graphql-tag';
import { beforeAll, describe, expect, it } from 'vitest';
import { AbandonedCheckoutService } from '../../application/abandoned-checkout.service';
import { ABANDONED_PURGE_TASK_ID } from '../../domain/constants';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { CodOrdersKit } from './cod-orders-kit';
import { accepted, aQuotedDraft, intakeSuite, type RestAnswer, signedPost, sql, submit } from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

const suite = intakeSuite(984, 'test-abandoned-checkout', {
  extra: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const PHONE = '0555123456';
const PHONE_E164 = '+213555123456';
const FORBIDDEN = 'FORBIDDEN';
/** No store has this id: snowflakes are far larger. */
const UNKNOWN_STORE_ID = '1';
const DAY_MS = 86_400_000;
const held = {} as { variant: string; bVariant: string };

const ABANDONED_CHECKOUTS = gql`
  query ($storeId: String, $after: String, $first: Int) {
    abandonedCheckouts(storeId: $storeId, after: $after, first: $first) {
      items {
        id
        storeId
        status
        customerName
        phoneE164
        items {
          variantId
          quantity
        }
      }
      nextCursor
    }
  }
`;

interface AbandonedPageView {
  readonly abandonedCheckouts: {
    readonly items: readonly { readonly id: string; readonly storeId: string; readonly customerName: string }[];
    readonly nextCursor: string | null;
  };
}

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

const rowsOf = (deviceId: string): Promise<AbandonedRow[]> =>
  sql<AbandonedRow>(
    suite.app,
    `SELECT id::text AS id, "businessId"::text AS "businessId", "storeId"::text AS "storeId", "customerName", status,
       "convertedOrderId"::text AS "convertedOrderId"
     FROM abandoned_checkout WHERE "deviceId" = $1`,
    [deviceId],
  );

/** Plants a row of `store` last written `daysAgo` days ago; answers its device id. */
async function plantRow(store: StoreFixture, businessId: string, daysAgo: number): Promise<string> {
  const deviceId = randomUUID();
  const at = new Date(Date.now() - daysAgo * DAY_MS);
  await sql(
    suite.app,
    `INSERT INTO abandoned_checkout ("id", "businessId", "storeId", "deviceId", "phoneE164", "customerName",
       "wilayaCode", "communeOns", "stopdesk", "items", "status", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, 'Old Buyer', '16', 1601, false, '[]', 'abandoned', $6, $6)`,
    [String(Date.now()) + String(Math.floor(Math.random() * 1000)), businessId, store.id, deviceId, PHONE_E164, at],
  );
  return deviceId;
}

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
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body).toEqual(first.body);
    expect(first.body).toMatchObject({ status: 'abandoned' });
    const rows = await rowsOf(deviceId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ customerName: 'Amina Benali', storeId: storeA().id });
  });

  it('refuses a form without a valid phone, and keeps a row in the signed store whatever the body names', async () => {
    // Arrange
    const deviceId = randomUUID();
    const invalid = { ...aForm(randomUUID(), held.variant), orderClient: { name: 'X', phone: '12' } };
    const foreignIds = {
      ...aForm(deviceId, held.variant),
      storeId: storeB().id,
      businessId: suite.fixtures.b.businessId,
    };

    // Act
    const refused = await send(storeA(), invalid);
    const kept = await send(storeA(), foreignIds);

    // Assert
    expect(refused).toEqual({ status: 400, body: { code: 'abandoned.invalid-body' } });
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
    expect(resent).toEqual({ status: 200, body: { id: row?.id, status: 'converted' } });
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

describe('the abandoned-checkout purge (D3422)', () => {
  it('the purge removes rows older than 90 days', async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    const oldA = await plantRow(storeA(), a.businessId, 91);
    const oldB = await plantRow(storeB(), b.businessId, 91);
    const recent = await plantRow(storeA(), a.businessId, 89);
    const ctx = await suite.app.get(RequestContextService).create({ apiType: 'admin' });

    // Act
    const { deleted } = await suite.app.get(AbandonedCheckoutService).purge(asOperationContext(ctx), new Date());

    // Assert
    expect(deleted).toBeGreaterThanOrEqual(2);
    expect(await rowsOf(oldA)).toEqual([]);
    expect(await rowsOf(oldB)).toEqual([]);
    expect(await rowsOf(recent)).toHaveLength(1);
    const taskIds = suite.app.get(ConfigService).schedulerOptions.tasks.map((task) => task.id);
    expect(taskIds).toContain(ABANDONED_PURGE_TASK_ID);
  });
});
