import { randomUUID } from 'node:crypto';
import { QUOTE_TTL_SECONDS, type PublicQuote } from '@cod/shared';
import { ProductVariantService } from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { quoteHashOf } from '../../domain/intake-request';
import {
  aDraftOf,
  aFirstOrderOffer,
  accepted,
  aQuotedDraft,
  codOrdersWhere,
  intakeSuite,
  quoteOf,
  sql,
  storedAndVendureTotals,
  submit,
} from './order-intake-http-kit';
import { aVariant, storeContext } from './order-mechanics-kit';
import { shopPaysWithCod } from './shop-cod-attempt';
import { counted } from './test-meter';

const suite = intakeSuite(974, 'test-order-intake');
const LIST_PRICE = 3_500;
const B_PRICE = 7_777; // Store B's list price, which never appears in an answer for store A.
const held = {} as { plain: string; firstOnly: string; other: string; drifting: string; bVariant: string };

const storeA = () => suite.fixtures.a.stores[0];
const ordersInA = (): Promise<number> => codOrdersWhere(suite.app, '"businessId"', suite.fixtures.a.businessId);

beforeAll(async () => {
  const { app, fixtures } = suite;
  held.plain = await aVariant(app, storeA(), 'Kaftan', LIST_PRICE);
  held.firstOnly = await aVariant(app, storeA(), 'Gandoura', LIST_PRICE);
  held.other = await aVariant(app, fixtures.a.stores[1], 'Burnous', LIST_PRICE);
  held.drifting = await aVariant(app, storeA(), 'Haik', LIST_PRICE);
  held.bVariant = await aVariant(app, fixtures.b.stores[0], 'Melhfa B', B_PRICE);
  await aFirstOrderOffer(app, fixtures.a, storeA(), held.firstOnly);
});

describe('POST /store/orders (P3.S4, #322, D3404)', () => {
  it('a valid submit returns 201 with number #00000001 and the token totals', async () => {
    // Arrange
    const { draft, quote } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain });

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(answer.status).toBe(201);
    const body = accepted(answer);
    expect(body).toMatchObject({ status: 'pending', track: '#00000001', total: quote.total });
    expect(body.orderItems[0]?.unitPrice).toBe(quote.lines[0]?.unitPrice);
    expect(body.discounts).toEqual(quote.discounts.map(({ offerId, amount }) => ({ offerId, amount })));
  });

  it('cod_order totals match the Vendure order', async () => {
    // Arrange
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain, quantity: 2 });

    // Act
    const body = accepted(await submit(suite.app, storeA().id, draft));

    // Assert
    const { stored, vendure } = await storedAndVendureTotals(suite.app, storeA(), body.id);
    expect(stored).toEqual(vendure);
    expect(vendure.status).toBe('Pending');
  });

  it('the stored order carries signals and attribution', async () => {
    // Arrange
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), {
      variantId: held.plain,
      phone: '0555123456',
      extra: { fbp: 'fb.1.1700000000.42', attribution: { utmSource: 'facebook' } },
    });

    // Act
    const body = accepted(await submit(suite.app, storeA().id, draft));

    // Assert
    const [row] = await sql<Record<string, unknown>>(
      suite.app,
      `SELECT "deviceId", "pageMs", "formMs", fbp, attribution, channel, "phoneE164", signals FROM cod_order WHERE id = $1`,
      [body.id],
    );
    expect(row).toMatchObject({
      deviceId: draft.deviceId,
      pageMs: draft.pageMs,
      formMs: draft.formMs,
      fbp: 'fb.1.1700000000.42',
      attribution: { utmSource: 'facebook' },
      channel: 'storefront',
      phoneE164: '+213555123456',
    });
  });

  it('writes exactly one order.placed outbox row with dedupe key quoteHash', async () => {
    // Arrange
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain });

    // Act
    const body = accepted(await submit(suite.app, storeA().id, draft));

    // Assert
    const rows = await sql<{ businessId: string; aggregateId: string; payload: Record<string, unknown> }>(
      suite.app,
      `SELECT "businessId"::text AS "businessId", "aggregateId"::text AS "aggregateId", payload FROM outbox_event
        WHERE topic = 'order.placed' AND "dedupeKey" = $1`,
      [quoteHashOf(draft.quoteToken)],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ businessId: suite.fixtures.a.businessId, aggregateId: body.id });
    expect(rows[0]?.payload).toMatchObject({ orderNumber: body.track, storeId: storeA().id, total: body.total });
  });

  it('order_counter equals the pending orders of the store', async () => {
    // Arrange
    const store = suite.fixtures.a.stores[1];
    for (let placed = 0; placed < 3; placed += 1) {
      const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, store, { variantId: held.other });
      await submit(suite.app, store.id, draft);
    }

    // Act
    const [counter] = await sql<{ count: number }>(
      suite.app,
      `SELECT count FROM order_counter WHERE "storeId" = $1 AND status = 'Pending'`,
      [store.id],
    );

    // Assert
    expect(counter?.count).toBe(3);
  });

  it('a tampered token is refused with a fresh public quote and creates no order', async () => {
    // Arrange
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain });
    const [version, payload, signature] = draft.quoteToken.split('.');
    const tampered = { ...draft, quoteToken: [version, payload, `${signature ?? ''}x`].join('.') };
    const before = await ordersInA();

    // Act
    const answer = await submit(suite.app, storeA().id, tampered);

    // Assert
    expect(answer.status).toBe(409);
    expect(answer.body).toMatchObject({ code: 'QUOTE_MISMATCH' });
    expect(typeof quoteOf(answer).quoteToken).toBe('string');
    expect(await ordersInA()).toBe(before);
  });

  it("another store's token is refused, and nothing of store B answers", async () => {
    // Arrange
    const { b } = suite.fixtures;
    const { draft } = await aQuotedDraft(suite.app, b, b.stores[0], { variantId: held.bVariant });

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(answer.status).toBe(409);
    const quote = quoteOf(answer);
    expect(quote.lines.map((line) => line.unitPrice)).not.toContain(B_PRICE);
    expect(quote.available).toBe(false);
  });

  it('an expired token is refused', async () => {
    // Arrange
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + (QUOTE_TTL_SECONDS + 60) * 1000);

    // Act
    const answer = await submit(suite.app, storeA().id, draft).finally(() => vi.useRealTimers());

    // Assert
    expect(answer.status).toBe(409);
    expect(answer.body).toMatchObject({ code: 'QUOTE_MISMATCH' });
  });

  it('ignores a body storeId and prices in the signed store', async () => {
    // Arrange
    const { b } = suite.fixtures;
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain });
    const smuggled = { ...draft, storeId: b.stores[0].id, businessId: b.businessId };

    // Act
    const body = accepted(await submit(suite.app, storeA().id, smuggled));

    // Assert
    const [row] = await sql<{ businessId: string; storeId: string }>(
      suite.app,
      'SELECT "businessId"::text AS "businessId", "storeId"::text AS "storeId" FROM cod_order WHERE id = $1',
      [body.id],
    );
    expect(row).toEqual({ businessId: suite.fixtures.a.businessId, storeId: storeA().id });
  });

  describe('a returning buyer and a first-order offer (#322)', () => {
    const PHONE = '0555000777';
    let historyQuote: PublicQuote;
    let deviceId: string;

    beforeAll(async () => {
      const prior = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain, phone: PHONE });
      await submit(suite.app, storeA().id, prior.draft);
    });

    it('refuses a history-free token whose buyer history changes the total', async () => {
      // Arrange
      const { draft, quote } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), {
        variantId: held.firstOnly,
        phone: PHONE,
      });
      deviceId = draft.deviceId;

      // Act
      const answer = await submit(suite.app, storeA().id, draft);

      // Assert
      expect(answer.status).toBe(409);
      historyQuote = quoteOf(answer);
      expect(quote.total).toBeLessThan(LIST_PRICE + quote.delivery.price);
      expect(historyQuote.total).toBe(LIST_PRICE + historyQuote.delivery.price);
      expect(historyQuote.applied).toEqual([]);
    });

    it('a returning buyer re-submitting the 409 quote gets 201', async () => {
      // Arrange
      const draft = aDraftOf({ variantId: held.firstOnly, phone: PHONE, deviceId });
      const resubmitted = { ...draft, quoteToken: historyQuote.quoteToken };

      // Act
      const answer = await submit(suite.app, storeA().id, resubmitted);

      // Assert
      expect(answer.status).toBe(201);
      expect(accepted(answer).total).toBe(historyQuote.total);
    });
  });

  it('resubmitting the same token and device within 60 s returns the original order', async () => {
    // Arrange
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain });
    const first = accepted(await submit(suite.app, storeA().id, draft));

    // Act
    const again = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(again.status).toBe(201);
    expect(accepted(again)).toMatchObject({ id: first.id, track: first.track, total: first.total });
    expect(await codOrdersWhere(suite.app, '"quoteHash"', quoteHashOf(draft.quoteToken))).toBe(1);
  });

  it('reusing a token from another device answers QUOTE_USED', async () => {
    // Arrange
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain });
    await submit(suite.app, storeA().id, draft);

    // Act
    const answer = await submit(suite.app, storeA().id, { ...draft, deviceId: randomUUID() });

    // Assert
    expect(answer).toEqual({ status: 409, body: { code: 'QUOTE_USED' } });
  });

  it('a Shop addPaymentToOrder with cod is refused', async () => {
    // Act
    const errorCode = await shopPaysWithCod(suite.environment.shopClient, storeA(), held.plain);

    // Assert
    expect(errorCode).toBe('INELIGIBLE_PAYMENT_METHOD_ERROR');
  });

  it('an empty body answers 400', async () => {
    // Act
    const answer = await submit(suite.app, storeA().id, {});

    // Assert
    expect(answer).toEqual({ status: 400, body: { code: 'order.invalid-draft' } });
  });

  it('increments pricing_quote_mismatch_total when the recompute differs', async () => {
    // Arrange
    const { draft, quote } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.drifting });
    const ctx = await storeContext(suite.app, storeA(), 'admin');
    await suite.app
      .get(ProductVariantService)
      .createOrUpdateProductVariantPrice(ctx, held.drifting, LIST_PRICE + 100, ctx.channelId);

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(answer.status).toBe(201);
    expect(accepted(answer).total).toBe(quote.total);
    expect(counted.filter(({ name }) => name === 'pricing_quote_mismatch_total')).toEqual([
      { name: 'pricing_quote_mismatch_total', value: 1 },
    ]);
  });
});
