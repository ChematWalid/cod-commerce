import { randomUUID } from 'node:crypto';
import { PricingService } from '@cod/plugin-offers';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { quoteHashOf } from '../../domain/intake-request';
import { SPAM_GATE, type SpamGate } from '../../domain/spam-gate';
import {
  accepted,
  aFirstOrderOffer,
  aQuotedDraft,
  codOrdersWhere,
  type DraftSpec,
  intakeSuite,
  quoteOf,
  sql,
  submit,
} from './order-intake-http-kit';
import {
  aTurnstileToken,
  challengeStub,
  drainBucket,
  FAILING_ANSWER,
  holdsOf,
  passingAnswerFor,
  placedEventsOf,
  refillBucket,
  spendBucket,
} from './intake-holds-kit';
import { aVariant } from './order-mechanics-kit';

const challenge = challengeStub();
const suite = intakeSuite(981, 'test-order-intake-holds', { challenge: challenge.options });
const held = {} as { a: string; b: string; firstOrder: string };

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];
const storeB = (): StoreFixture => suite.fixtures.b.stores[0];

/** A draft of one variant in `store`, carrying its quote token and, unless `spec` says otherwise, a new Turnstile token. */
async function quoted(business: BusinessFixture, store: StoreFixture, spec: Partial<DraftSpec> = {}) {
  const variantId = store.id === storeA().id ? held.a : held.b;
  const extra = { turnstileToken: aTurnstileToken(), ...spec.extra };
  const { draft } = await aQuotedDraft(suite.app, business, store, { variantId, ...spec, extra });
  return draft;
}

const quotedInA = (spec: Partial<DraftSpec> = {}) => quoted(suite.fixtures.a, storeA(), spec);
const answerWith = (answer: Record<string, unknown>): void => {
  challenge.stub().answerWith(answer);
};

beforeAll(async () => {
  held.a = await aVariant(suite.app, storeA(), 'Kaftan', 3_500);
  held.b = await aVariant(suite.app, storeB(), 'Melhfa', 4_200);
  held.firstOrder = await aVariant(suite.app, storeA(), 'Haik', 5_000);
  await aFirstOrderOffer(suite.app, suite.fixtures.a, storeA(), held.firstOrder);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('holds at intake (D3410, D3411, D3413)', () => {
  it('with an always-fail answer the order is held with TURNSTILE_FAILED, not rejected', async () => {
    // Arrange
    answerWith(FAILING_ANSWER);
    const draft = await quotedInA();

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(answer.status).toBe(201);
    expect(accepted(answer).track).toBeNull();
    const holds = await holdsOf(suite.app, quoteHashOf(draft.quoteToken));
    expect(holds.map(({ reasons }) => reasons)).toEqual([['TURNSTILE_FAILED']]);
    expect(holds[0]?.id).toBe(accepted(answer).id);
    expect(await codOrdersWhere(suite.app, '"businessId"', suite.fixtures.a.businessId)).toBe(0);
  });

  it('a held intake answers 201 without a number and writes no outbox row', async () => {
    // Arrange
    answerWith(FAILING_ANSWER);
    const heldAnswer = await submit(suite.app, storeA().id, await quotedInA());
    answerWith(passingAnswerFor(storeA().id));

    // Act
    const next = await submit(suite.app, storeA().id, await quotedInA());

    // Assert
    expect(heldAnswer.status).toBe(201);
    expect(accepted(heldAnswer)).toMatchObject({ status: 'pending', track: null, orderItems: [{ unitPrice: 3_500 }] });
    expect(accepted(next).track).toBe('#00000001');
    expect(await placedEventsOf(suite.app, suite.fixtures.a.businessId)).toBe(1);
  });

  it('a SpamGate returning reject creates no order and consumes no number', async () => {
    // Arrange
    answerWith(passingAnswerFor(storeB().id));
    vi.spyOn(suite.app.get<SpamGate>(SPAM_GATE), 'evaluate').mockResolvedValueOnce({ verdict: 'reject' });
    const draft = await quoted(suite.fixtures.b, storeB());

    // Act
    const refused = await submit(suite.app, storeB().id, draft);
    const next = await submit(suite.app, storeB().id, await quoted(suite.fixtures.b, storeB()));

    // Assert
    expect(refused).toEqual({ status: 403, body: { code: 'order.refused' } });
    expect(await holdsOf(suite.app, quoteHashOf(draft.quoteToken))).toEqual([]);
    expect(await codOrdersWhere(suite.app, '"quoteHash"', quoteHashOf(draft.quoteToken))).toBe(0);
    expect(accepted(next).track).toBe('#00000001');
  });

  it('the sixth submit from one device in a minute is held with RATE_LIMIT_DEVICE, not 429', async () => {
    // Arrange
    answerWith(passingAnswerFor(storeA().id));
    const deviceId = randomUUID();
    const tracks: (string | null)[] = [];
    for (let placed = 0; placed < 5; placed += 1) {
      tracks.push(accepted(await submit(suite.app, storeA().id, await quotedInA({ deviceId }))).track);
    }
    const sixth = await quotedInA({ deviceId });

    // Act
    const answer = await submit(suite.app, storeA().id, sixth);

    // Assert
    expect(tracks.every((track) => track !== null)).toBe(true);
    expect(answer.status).toBe(201);
    expect(accepted(answer).track).toBeNull();
    const holds = await holdsOf(suite.app, quoteHashOf(sixth.quoteToken));
    expect(holds.map(({ reasons }) => reasons)).toEqual([['RATE_LIMIT_DEVICE']]);
  });

  it('the sixty-first submit from one IP in a minute is held with RATE_LIMIT_IP, not 429', async () => {
    // Arrange
    answerWith(passingAnswerFor(storeA().id));
    const clientIp = '198.51.100.61';
    const earlier = await spendBucket(suite.app, 'storefront-intake-ip', `${storeA().id}:${clientIp}`, 60);
    const draft = await quotedInA();

    // Act
    const answer = await submit(suite.app, storeA().id, draft, clientIp);

    // Assert
    expect(earlier.every(Boolean)).toBe(true);
    expect(answer.status).toBe(201);
    expect(accepted(answer).track).toBeNull();
    const holds = await holdsOf(suite.app, quoteHashOf(draft.quoteToken));
    expect(holds.map(({ reasons }) => reasons)).toEqual([['RATE_LIMIT_IP']]);
  });

  it('a submit without a turnstile token is accepted with signal TURNSTILE_MISSING', async () => {
    // Arrange
    answerWith(passingAnswerFor(storeA().id));
    const draft = await quotedInA({ extra: { turnstileToken: undefined } });

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(accepted(answer).track).not.toBeNull();
    const [row] = await sql<{ signals: string[] }>(suite.app, 'SELECT signals FROM cod_order WHERE id = $1', [
      accepted(answer).id,
    ]);
    expect(row?.signals).toEqual(['TURNSTILE_MISSING']);
  });

  it('a turnstile token issued for another store is held with TURNSTILE_FAILED', async () => {
    // Arrange
    answerWith(passingAnswerFor(storeB().id));
    const draft = await quotedInA();

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(accepted(answer).track).toBeNull();
    const holds = await holdsOf(suite.app, quoteHashOf(draft.quoteToken));
    expect(holds.map(({ reasons }) => reasons)).toEqual([['TURNSTILE_FAILED']]);
  });

  it('resubmitting a held token returns the same held 201', async () => {
    // Arrange
    answerWith(FAILING_ANSWER);
    const draft = await quotedInA();
    const first = await submit(suite.app, storeA().id, draft);

    // Act
    const again = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(again).toEqual(first);
    expect(await holdsOf(suite.app, quoteHashOf(draft.quoteToken))).toHaveLength(1);
    expect(await codOrdersWhere(suite.app, '"quoteHash"', quoteHashOf(draft.quoteToken))).toBe(0);
  });

  it('a held token cannot later become an order', async () => {
    // Arrange
    answerWith(FAILING_ANSWER);
    const draft = await quotedInA();
    await submit(suite.app, storeA().id, draft);
    answerWith(passingAnswerFor(storeA().id));

    // Act
    const answer = await submit(suite.app, storeA().id, { ...draft, deviceId: randomUUID() });

    // Assert
    expect(answer).toEqual({ status: 409, body: { code: 'QUOTE_USED' } });
    expect(await codOrdersWhere(suite.app, '"quoteHash"', quoteHashOf(draft.quoteToken))).toBe(0);
  });

  it('an over-bucket submit with a tampered token triggers no engine call', async () => {
    // Arrange
    answerWith(passingAnswerFor(storeA().id));
    const deviceId = randomUUID();
    await spendBucket(suite.app, 'storefront-intake-device', `${storeA().id}:${deviceId}`, 5);
    const draft = await quotedInA({ deviceId });
    const tampered = { ...draft, quoteToken: `${draft.quoteToken.slice(0, -2)}xx` };
    const quotes = vi.spyOn(suite.app.get(PricingService), 'quoteForScope');

    // Act
    const answer = await submit(suite.app, storeA().id, tampered);

    // Assert
    expect(answer).toEqual({ status: 403, body: { code: 'order.refused' } });
    expect(quotes).not.toHaveBeenCalled();
    expect(await holdsOf(suite.app, quoteHashOf(tampered.quoteToken))).toEqual([]);
  });

  describe('the shared store bucket (D3442)', () => {
    const FLOOD = 20;
    const FLOOD_IP = '198.51.100.99';

    afterEach(async () => {
      await refillBucket(suite.app, 'storefront-intake-store', storeA().id);
    });

    it('a flood of tampered submits from one over-IP client never holds a fresh buyer with RATE_LIMIT_STORE', async () => {
      // Arrange
      answerWith(passingAnswerFor(storeA().id));
      await drainBucket(suite.app, 'storefront-intake-store', storeA().id, 3);
      await spendBucket(suite.app, 'storefront-intake-ip', `${storeA().id}:${FLOOD_IP}`, 60);
      const quotedForged = await quotedInA({ extra: { turnstileToken: undefined } });
      const forged = { ...quotedForged, quoteToken: `${quotedForged.quoteToken.slice(0, -2)}xx` };
      const flood: number[] = [];
      for (let sent = 0; sent < FLOOD; sent += 1) {
        flood.push((await submit(suite.app, storeA().id, { ...forged, deviceId: randomUUID() }, FLOOD_IP)).status);
      }
      const draft = await quotedInA();

      // Act
      const answer = await submit(suite.app, storeA().id, draft, '203.0.113.42');

      // Assert
      expect(flood.every((status) => status === 403)).toBe(true);
      expect(answer.status).toBe(201);
      expect(accepted(answer).track).not.toBeNull();
      expect(await holdsOf(suite.app, quoteHashOf(draft.quoteToken))).toEqual([]);
    });
  });

  describe('single-use Turnstile tokens (D3441)', () => {
    /** A returning buyer's first-order cart and the 409 it gets: a history-free token its history refuses. */
    async function aRefusedReturningDraft(phone: string) {
      expect((await submit(suite.app, storeA().id, await quotedInA({ phone }))).status).toBe(201);
      const draft = await quotedInA({ variantId: held.firstOrder, phone });
      const refused = await submit(suite.app, storeA().id, draft);
      expect(refused.status).toBe(409);
      return { draft, quoteToken: quoteOf(refused).quoteToken ?? 'no token' };
    }

    it('a returning buyer re-submitting the 409 quote with a fresh Turnstile token gets 201', async () => {
      // Arrange
      answerWith(passingAnswerFor(storeA().id));
      const { draft, quoteToken } = await aRefusedReturningDraft('0555000771');

      // Act
      const answer = await submit(suite.app, storeA().id, { ...draft, quoteToken, turnstileToken: aTurnstileToken() });

      // Assert
      expect(answer.status).toBe(201);
      expect(accepted(answer).track).not.toBeNull();
    });

    it('re-submitting the 409 quote with the already-checked Turnstile token is held with TURNSTILE_FAILED', async () => {
      // Arrange
      answerWith(passingAnswerFor(storeA().id));
      const { draft, quoteToken } = await aRefusedReturningDraft('0555000772');

      // Act
      const answer = await submit(suite.app, storeA().id, { ...draft, quoteToken });

      // Assert
      expect(answer.status).toBe(201);
      expect(accepted(answer).track).toBeNull();
      const holds = await holdsOf(suite.app, quoteHashOf(quoteToken));
      expect(holds.map(({ reasons }) => reasons)).toEqual([['TURNSTILE_FAILED']]);
    });
  });
});
