import type { Quote } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import type { IntakeTransaction, PlacementOutcome } from '../../application/intake-transaction';
import type { DashboardOrder } from '../../domain/dashboard-order';
import { IntakeDraftInvalidError, IntakeStoreUnavailableError, OrderBuildRefusedError } from '../../domain/errors';
import type { BuyerSnapshot, VerifiedQuoteToken } from '../../domain/intake';
import type { TypeOrmCodOrderStore } from '../../infrastructure/cod-order.writer';
import { DashboardOrderPlacer } from '../../infrastructure/dashboard-order.placer';
import type { OffersIntakePricing } from '../../infrastructure/offers-pricing.adapter';
import { aQuote, aVerifiedToken } from '../support/intake-fixtures';

const STORE = { businessId: '11', storeId: '21' };
const ORDER: DashboardOrder = {
  client: {
    name: 'Amina B.',
    phone: '+213555123456',
    wilayaCode: '16',
    communeOns: '1601',
    address: null,
    deliveryType: 'home',
    note: null,
  },
  lines: [{ variantId: '7', quantity: 1, contents: null }],
};
const OFFER_TOKEN = aVerifiedToken({ applied: [{ offerId: '401', amount: 300 }] });
const PLACED: PlacementOutcome = { kind: 'placed', codOrderId: '9001', orderNumber: '1001' };

interface World {
  readonly calls: string[];
  readonly modes: string[];
  readonly placements: { token: VerifiedQuoteToken; pricedWith: BuyerSnapshot }[];
  readonly placer: DashboardOrderPlacer;
}

/** A placer over fake pricing, snapshots and placement that log their calls in order. */
function worldOf(quote: Quote | Error | (() => Quote), outcome: PlacementOutcome | Error = PLACED): World {
  const calls: string[] = [];
  const modes: string[] = [];
  const placements: World['placements'] = [];
  const answer = <T>(value: T | Error): Promise<T> =>
    value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
  const pricing = {
    quote: (_op: unknown, _scope: unknown, _request: unknown, mode: string) => {
      modes.push(mode);
      calls.push('quote');
      return answer(typeof quote === 'function' ? quote() : quote);
    },
    verifySignature: () => ({ ok: true, token: OFFER_TOKEN }),
  } as unknown as OffersIntakePricing;
  const orders = {
    buyerSnapshot: (_op: unknown, _scope: unknown, _phone: string, offerIds: readonly string[]) => {
      calls.push(`snapshot ${offerIds.join(',')}`);
      return Promise.resolve({ orderCount: 2, uses: new Map(offerIds.map((id) => [id, 1])) });
    },
  } as unknown as TypeOrmCodOrderStore;
  const placement = {
    place: (_op: unknown, placed: { token: VerifiedQuoteToken; pricedWith: BuyerSnapshot }) => {
      calls.push('place');
      placements.push(placed);
      return answer(outcome);
    },
  } as unknown as IntakeTransaction;
  return { calls, modes, placements, placer: new DashboardOrderPlacer(pricing, orders, placement) };
}

const ctx = {} as RequestContext;

describe('DashboardOrderPlacer', () => {
  it("reads the buyer's orders and offer uses before the quote it places, and places the offer's use", async () => {
    // Arrange
    const world = worldOf(aQuote());

    // Act
    const placed = await world.placer.place(ctx, STORE, ORDER);

    // Assert
    expect(placed).toEqual({ id: '9001', orderNumber: '1001', total: aQuote().total });
    expect(world.calls).toEqual(['quote', 'snapshot 401', 'quote', 'place']);
    expect(world.modes).toEqual(['staff_order', 'staff_order']);
    expect(world.placements[0]?.token.applied).toEqual([{ offerId: '401', amount: 300 }]);
    expect(world.placements[0]?.pricedWith).toEqual({ orderCount: 2, uses: new Map([['401', 1]]) });
  });

  it.each([
    ['an unavailable line', aQuote({ available: false }), 'out_of_stock'],
    ['no token', aQuote({ quoteToken: null }), 'out_of_stock'],
    ['an unpriced delivery', aQuote({ delivery: { ...aQuote().delivery, resolved: false } }), 'delivery_unavailable'],
  ])('refuses %s before reading or placing anything', async (_label, quote, reason) => {
    // Arrange
    const world = worldOf(quote);

    // Act
    const refused = world.placer.place(ctx, STORE, ORDER);

    // Assert
    await expect(refused).rejects.toMatchObject({ reason });
    expect(world.calls).toEqual(['quote']);
  });

  it.each([
    ['too-many-units', 'too_many_units'],
    ['too-many-products', 'too_many_products'],
    ['not-available', 'out_of_stock'],
  ] as const)(
    'refuses an order with %s by its own reason, not as a pack that does not fit, naming the line',
    async (problem, reason) => {
      // Arrange
      const lineProblems = [{ variantId: '7', reason: problem }];
      const world = worldOf(aQuote({ available: false, quoteToken: null, lineProblems }));

      // Act
      const refused = world.placer.place(ctx, STORE, ORDER);

      // Assert
      await expect(refused).rejects.toMatchObject({ reason, lineProblems });
    },
  );

  it('refuses a pack that does not fit with its own reason, naming it', async () => {
    // Arrange
    const lineProblems = [{ variantId: '7', reason: 'choice-needed' as const, line: 0 }];
    const world = worldOf(aQuote({ available: false, quoteToken: null, lineProblems }));

    // Act
    const refused = world.placer.place(ctx, STORE, ORDER);

    // Assert
    await expect(refused).rejects.toMatchObject({ reason: 'pack_refused', lineProblems });
    expect(world.calls).toEqual(['quote']);
  });

  it("refuses with race_lost when the buyer's history changed under the placement", async () => {
    // Arrange
    const world = worldOf(aQuote(), { kind: 'race_lost' });

    // Act
    const refused = world.placer.place(ctx, STORE, ORDER);

    // Assert
    await expect(refused).rejects.toMatchObject({ reason: 'race_lost' });
  });

  it.each([
    ['an archived store', new IntakeStoreUnavailableError(), 'store_unavailable'],
    ['details today rules refuse', new IntakeDraftInvalidError(), 'invalid'],
  ])('answers %s as a refusal from the quote alone', async (_label, error, reason) => {
    // Arrange
    const world = worldOf(error);

    // Act
    const [quoted, placed] = await Promise.allSettled([
      world.placer.quote(ctx, STORE, ORDER),
      world.placer.place(ctx, STORE, ORDER),
    ]);

    // Assert
    expect([quoted, placed]).toEqual([
      { status: 'rejected', reason: expect.objectContaining({ reason }) as unknown },
      { status: 'rejected', reason: expect.objectContaining({ reason }) as unknown },
    ]);
  });

  it.each([
    ['no COD delivery method', 'setShippingMethod', 'store_unavailable'],
    ['the COD payment method disabled', 'addCodPayment', 'store_unavailable'],
    ['stock gone under the lock', 'stock', 'out_of_stock'],
  ])('answers a build refused for %s as a refusal', async (_label, step, reason) => {
    // Arrange
    const world = worldOf(aQuote(), new OrderBuildRefusedError(step, 'refused by the fake'));

    // Act
    const refused = world.placer.place(ctx, STORE, ORDER);

    // Assert
    await expect(refused).rejects.toMatchObject({ reason });
  });

  it('names the line that went off sale while the order was placed', async () => {
    // Arrange
    const lineProblems = [{ variantId: '7', reason: 'not-available' as const }];
    const quotes = [aQuote(), aQuote(), aQuote({ available: false, quoteToken: null, lineProblems })];
    const world = worldOf(() => quotes.shift() ?? aQuote(), new OrderBuildRefusedError('stock', 'refused by the fake'));

    // Act
    const refused = world.placer.place(ctx, STORE, ORDER);

    // Assert
    await expect(refused).rejects.toMatchObject({ reason: 'out_of_stock', lineProblems });
  });

  it('keeps any other build refusal a fault of the server', async () => {
    // Arrange
    const fault = new OrderBuildRefusedError('ArrangingPayment', 'refused by the fake');
    const world = worldOf(aQuote(), fault);

    // Act
    const failed = world.placer.place(ctx, STORE, ORDER);

    // Assert
    await expect(failed).rejects.toBe(fault);
  });

  it('fails loudly, never as a refusal, when a merchant order meets a quote claim', async () => {
    // Arrange
    const world = worldOf(aQuote(), { kind: 'claimed', claim: { kind: 'order' } as never });

    // Act
    const failed = world.placer.place(ctx, STORE, ORDER);

    // Assert
    await expect(failed).rejects.toThrow('A merchant order claims no quote token');
  });
});
