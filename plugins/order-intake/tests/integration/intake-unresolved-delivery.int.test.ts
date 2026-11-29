import { randomUUID } from 'node:crypto';
import { PricingService } from '@cod/plugin-offers';
import { type PublicOrderDraftInput, publicOrderDraftSchema, toBusinessId, toStoreId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { quoteHashOf } from '../../domain/intake-request';
import { spoolEntryOf } from '../../domain/spool';
import {
  aTurnstileToken,
  challengeStub,
  FAILING_ANSWER,
  holdsOf,
  passingAnswerFor,
  spendBucket,
} from './intake-holds-kit';
import { postgresShutdown, rawValkey, replaySpool, resetSpool, spoolOf } from './intake-spool-kit';
import { aQuotedDraft, codOrdersWhere, intakeSuite, submit } from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

/*
 * #358: a quote whose delivery did not resolve is signed with shipping 0 (`dr` 0). The priced path refuses it (#322);
 * these cases prove a hold, the spool and its replay never record it at shipping 0 either.
 */

const APP_ENV = 'test-intake-unresolved-delivery';
const challenge = challengeStub();
const suite = intakeSuite(988, APP_ENV, { challenge: challenge.options });
const redis = rawValkey();
const held = {} as { variant: string };

/** El Madania (Alger) has no carrier desk in the geo data, so a desk delivery there never resolves. */
const NO_DESK_COMMUNE = '1603';

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];

/** A desk draft to a commune without a desk, carrying its public quote's token, from a new device. */
async function undeliveredDraft(deviceId: string = randomUUID()): Promise<PublicOrderDraftInput> {
  const extra = {
    turnstileToken: aTurnstileToken(),
    stopdesk: true,
    orderClient: { name: 'Amina Buyer', phone: '0555123456', provinceCode: '16' as const, townOns: NO_DESK_COMMUNE },
  };
  const { draft, quote } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), {
    variantId: held.variant,
    deviceId,
    extra,
  });
  expect(quote.delivery).toMatchObject({ resolved: false, price: 0 });
  return draft;
}

/** No hold, no order: nothing of the submit was recorded. */
async function expectNothingRecorded(draft: PublicOrderDraftInput): Promise<void> {
  const quoteHash = quoteHashOf(draft.quoteToken);
  expect(await holdsOf(suite.app, quoteHash)).toEqual([]);
  expect(await codOrdersWhere(suite.app, '"quoteHash"', quoteHash)).toBe(0);
}

beforeAll(async () => {
  held.variant = await aVariant(suite.app, storeA(), 'Kaftan', 3_500);
});

beforeEach(async () => {
  challenge.stub().answerWith(passingAnswerFor(storeA().id));
  await resetSpool(redis, APP_ENV);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetSpool(redis, APP_ENV);
  redis.disconnect();
});

describe('a held submit never records an unresolved delivery (#358)', () => {
  it('refuses a failed-Turnstile submit whose token delivery was unresolved, recording nothing', async () => {
    // Arrange
    challenge.stub().answerWith(FAILING_ANSWER);
    const draft = await undeliveredDraft();

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(answer).toEqual({ status: 403, body: { code: 'order.refused' } });
    await expectNothingRecorded(draft);
  });

  it('refuses a submit over its device bucket whose token delivery was unresolved, recording nothing', async () => {
    // Arrange
    const deviceId = randomUUID();
    await spendBucket(suite.app, 'storefront-intake-device', `${storeA().id}:${deviceId}`, 5);
    const draft = await undeliveredDraft(deviceId);

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(answer).toEqual({ status: 403, body: { code: 'order.refused' } });
    await expectNothingRecorded(draft);
  });

  it('answers a passing submit with the 409 of the priced path, as before', async () => {
    // Arrange
    const draft = await undeliveredDraft();

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(answer.status).toBe(409);
    await expectNothingRecorded(draft);
  });
});

describe('the spool never keeps or replays an unresolved delivery (#358)', () => {
  it('answers an empty 503 instead of spooling a held submit whose token delivery was unresolved', async () => {
    // Arrange
    challenge.stub().answerWith(FAILING_ANSWER);
    const draft = await undeliveredDraft();
    // Postgres goes away at the token check, before the hold path weighs the token: the submit reaches the spool.
    vi.spyOn(suite.app.get(PricingService), 'verifyQuoteForScope').mockRejectedValue(postgresShutdown());

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(answer).toEqual({ status: 503, body: null });
    expect(await spoolOf(suite.app).length()).toBe(0);
  });

  it.each([
    ['held', ['TURNSTILE_FAILED'] as const],
    ['priced', [] as const],
  ])('replays a %s entry whose token delivery was unresolved without writing a hold', async (_case, holdReasons) => {
    // Arrange: an entry spooled before the #358 check existed
    const draft = await undeliveredDraft();
    const scope = { businessId: toBusinessId(suite.fixtures.a.businessId), storeId: toStoreId(storeA().id) };
    const signals = { client: { ip: null, signer: 'kid-1' }, receivedAt: new Date() };
    const screening = { holdReasons: [...holdReasons], signals: [] };
    const entry = spoolEntryOf({ scope, draft: publicOrderDraftSchema.parse(draft), signals, screening });
    await spoolOf(suite.app).append(entry);

    // Act
    const report = await replaySpool(suite.app);

    // Assert
    expect(report).toMatchObject({ held: 0, replayed: 0 });
    expect(await spoolOf(suite.app).length()).toBe(0);
    await expectNothingRecorded(draft);
  });
});
