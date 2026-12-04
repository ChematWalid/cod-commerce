import { randomUUID } from 'node:crypto';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { INTAKE_API_ROUTES, toBusinessId, toStoreId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { SPAM_GATE, type SpamGate } from '../../domain/spam-gate';
import { PgAbandonedCheckoutWriter } from '../../infrastructure/pg-abandoned-checkout.writer';
import { ABANDONED_CHECKOUTS, type AbandonedPageView } from './abandoned-checkout-kit';
import { CodOrdersKit } from './cod-orders-kit';
import { accepted, aQuotedDraft, intakeSuite, type RestAnswer, signedPost, sql, submit } from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

const suite = intakeSuite(980, 'test-abandoned-on-hold', {
  extra: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const PHONE = '0555123456';
const held = {} as { variant: string };

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];

/** A form of {@link held}'s variant from `deviceId` with a valid name, phone, wilaya and commune. */
const aForm = (deviceId: string, name: string): Record<string, unknown> => ({
  deviceId,
  stopdesk: false,
  orderClient: { name, phone: PHONE, provinceCode: '16', townOns: '1601' },
  orderItems: [{ variantId: held.variant, quantity: 1 }],
});

const send = (body: unknown): Promise<RestAnswer> =>
  signedPost(suite.app, { path: INTAKE_API_ROUTES.abandoned, storeId: storeA().id, body });

const rowsOf = (deviceId: string) =>
  sql<{ status: string; customerName: string; convertedOrderId: string | null }>(
    suite.app,
    `SELECT status, "customerName", "convertedOrderId"::text AS "convertedOrderId"
     FROM abandoned_checkout WHERE "deviceId" = $1`,
    [deviceId],
  );

/** A quoted draft of {@link held}'s variant by {@link PHONE} from `deviceId`. */
const quotedFrom = async (deviceId: string) =>
  (await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.variant, phone: PHONE, deviceId }))
    .draft;

/** The next gate verdict holds the submit as a test order. */
const holdNextSubmit = (): void => {
  vi.spyOn(suite.app.get<SpamGate>(SPAM_GATE), 'evaluate').mockResolvedValueOnce({
    verdict: 'hold',
    reasons: [{ code: 'TEST_ORDER' }],
    device: null,
  });
};

beforeAll(async () => {
  held.variant = await aVariant(suite.app, storeA(), 'Kaftan', 3_500);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a held submit leaves its abandoned checkout on hold (#342, D4509)', () => {
  it('takes the held buyer off the abandoned list, and a later placed order converts the row', async () => {
    // Arrange
    const kit = new CodOrdersKit(suite.app, suite.environment.adminClient);
    const deviceId = randomUUID();
    await send(aForm(deviceId, 'Held Buyer'));
    const draft = await quotedFrom(deviceId);
    holdNextSubmit();
    await kit.signIn(suite.fixtures.a.owner, storeA());

    // Act
    const hold = accepted(await submit(suite.app, storeA().id, draft));
    const page = await kit.client.query<AbandonedPageView>(ABANDONED_CHECKOUTS, { storeId: storeA().id });
    const whileHeld = await rowsOf(deviceId);
    const order = accepted(await submit(suite.app, storeA().id, await quotedFrom(deviceId)));

    // Assert
    expect(hold.track).toBeNull();
    expect(page.abandonedCheckouts.items.map((item) => item.customerName)).not.toContain('Held Buyer');
    expect(whileHeld).toEqual([{ status: 'on_hold', customerName: 'Held Buyer', convertedOrderId: null }]);
    expect(order.track).not.toBeNull();
    expect(await rowsOf(deviceId)).toEqual([
      expect.objectContaining({ status: 'converted', convertedOrderId: order.id }),
    ]);
  });

  it('keeps a hold with no earlier send on hold, with the held form, when a send lands after it', async () => {
    // Arrange
    const deviceId = randomUUID();
    const draft = await quotedFrom(deviceId);
    holdNextSubmit();

    // Act
    accepted(await submit(suite.app, storeA().id, draft));
    const late = await send(aForm(deviceId, 'Late Send'));

    // Assert
    expect(late).toEqual({ status: 200, body: { status: 'abandoned' } });
    expect(await rowsOf(deviceId)).toEqual([
      { status: 'on_hold', customerName: 'Amina Buyer', convertedOrderId: null },
    ]);
  });

  it("reopens only the buyer's on-hold row of the store as abandoned once its hold is discarded (D4509)", async () => {
    // Arrange
    const deviceId = randomUUID();
    const otherDevice = randomUUID();
    holdNextSubmit();
    accepted(await submit(suite.app, storeA().id, await quotedFrom(deviceId)));
    await send(aForm(otherDevice, 'Other Buyer'));
    const ctx = asOperationContext(await suite.app.get(RequestContextService).create({ apiType: 'admin' }));
    const scope = { businessId: toBusinessId(suite.fixtures.a.businessId), storeId: toStoreId(storeA().id) };
    const buyer = { phoneE164: '+213555123456' };

    // Act: discard deletes the hold, then reopens (a live hold of the same buyer keeps the row on hold)
    await sql(suite.app, 'DELETE FROM intake_hold WHERE "deviceId" = $1', [deviceId]);
    const writer = suite.app.get(PgAbandonedCheckoutWriter);
    await writer.reopen(ctx, scope, { ...buyer, deviceId }, new Date());
    await writer.reopen(ctx, scope, { ...buyer, deviceId: otherDevice }, new Date());

    // Assert
    expect(await rowsOf(deviceId)).toEqual([
      { status: 'abandoned', customerName: 'Amina Buyer', convertedOrderId: null },
    ]);
    expect(await rowsOf(otherDevice)).toEqual([
      { status: 'abandoned', customerName: 'Other Buyer', convertedOrderId: null },
    ]);
  });
});
