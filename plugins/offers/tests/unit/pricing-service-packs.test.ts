import type { PackedUnits, QuoteRequestInput } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { STAFF_QUOTE_OPTIONS } from '../../application/pricing.service';
import type { PackPosition } from '../../domain/ports/pack-options.port';
import { anAddonConfig } from '../support/addon';
import { anActiveOffer, scopeA } from '../support/offer-records';
import { aRequest, setUpPricing } from '../support/pricing-service';

const PACK = '90';
const RED: PackedUnits[] = [{ variantId: '31', quantity: 1 }];
const BLUE: PackedUnits[] = [{ variantId: '32', quantity: 1 }];
const GONE: PackedUnits[] = [{ variantId: '33', quantity: 1 }];
const RED_OR_BLUE: readonly PackPosition[] = [
  { productId: '3', quantity: 1, isOpen: true, choices: [{ variantId: '31' }, { variantId: '32' }] },
];

const packLine = (contents?: PackedUnits[], quantity = 1) => ({ variantId: PACK, quantity, contents });
const cartOf = (...lines: QuoteRequestInput['lines']): QuoteRequestInput => aRequest(1, { lines });

function setUpPacks() {
  const pricing = setUpPricing();
  pricing.packs.packs.set(PACK, RED_OR_BLUE);
  const ctx = pricing.stores.contextOf(scopeA);
  const quote = (cart: QuoteRequestInput) => pricing.service.quoteForScope(ctx, scopeA, cart, STAFF_QUOTE_OPTIONS);
  return { ...pricing, ctx, quote };
}

describe('PricingService: packs', () => {
  it('signs a pack that holds what it allows', async () => {
    const { quote } = setUpPacks();

    const answer = await quote(cartOf(packLine(RED)));

    expect(answer).toMatchObject({ available: true, packProblems: [], total: 2_400 });
    expect(answer.quoteToken).not.toBeNull();
  });

  it.each([
    ['choice-needed', packLine()],
    ['pack-changed', packLine(GONE)],
    ['pack-changed', { variantId: '11', quantity: 1, contents: RED }],
  ])('answers %s without a token', async (reason, line) => {
    const { quote } = setUpPacks();

    const answer = await quote(cartOf({ variantId: '12', quantity: 1 }, line));

    expect(answer).toMatchObject({
      available: false,
      quoteToken: null,
      expiresAt: null,
      lineProblems: [],
      packProblems: [{ variantId: line.variantId, reason }],
    });
  });

  it.each([
    ['first', [packLine(RED), packLine(GONE)]],
    ['last', [packLine(GONE), packLine(RED)]],
  ])('checks every line as it was sent: the allowed pack comes %s', async (_place, lines) => {
    const { quote } = setUpPacks();

    const answer = await quote(cartOf(...lines));

    expect(answer).toMatchObject({ quoteToken: null, packProblems: [{ variantId: PACK, reason: 'pack-changed' }] });
  });

  it('names a pack once when two of its lines have the same problem', async () => {
    const { quote } = setUpPacks();

    const answer = await quote(cartOf(packLine(), packLine()));

    expect(answer.packProblems).toEqual([{ variantId: PACK, reason: 'choice-needed' }]);
  });

  it('refuses an order of too many units, the products in the packs counted', async () => {
    const { quote, packs } = setUpPacks();
    packs.packs.set(PACK, [{ productId: '3', quantity: 99, isOpen: false, choices: [{ variantId: '31' }] }]);
    const full = [{ variantId: '31', quantity: 99 }];

    const [fits, tooMany] = [await quote(cartOf(packLine(full, 50))), await quote(cartOf(packLine(full, 51)))];

    expect(fits.packProblems).toEqual([]);
    expect(tooMany).toMatchObject({ quoteToken: null, packProblems: [{ variantId: PACK, reason: 'too-many-units' }] });
  });

  it('says nothing of the contents of a pack the store does not sell', async () => {
    const { quote } = setUpPacks();

    const answer = await quote(cartOf({ variantId: '99', quantity: 1, contents: RED }));

    expect(answer).toMatchObject({
      lineProblems: [{ variantId: '99', reason: 'not-available' }],
      packProblems: [],
    });
  });

  it('counts both colours of a pack towards one quantity tier', async () => {
    const { quote, seed } = setUpPacks();
    seed(
      scopeA,
      anActiveOffer({
        config: { priceMode: 'percent', tiers: [{ quantity: 2, price: 10 }] },
        targets: [{ role: 'buy', refType: 'product', refId: '9' }],
      }),
    );

    const [twoColours, oneColour] = [
      await quote(cartOf(packLine(RED), packLine(BLUE))),
      await quote(cartOf(packLine(RED, 2))),
    ];

    expect(twoColours.total).toBe(4_320);
    expect({ ...twoColours, quoteToken: null }).toEqual({ ...oneColour, quoteToken: null });
  });

  it('refuses the token of a red pack for a blue one', async () => {
    const { quote, service, ctx } = setUpPacks();
    const { quoteToken } = await quote(cartOf(packLine(RED)));

    const verdict = await service.verifyQuoteForScope(ctx, scopeA, quoteToken ?? '', cartOf(packLine(BLUE)));

    expect(verdict).toMatchObject({ ok: false, reason: 'cart_mismatch' });
  });

  it('reads the packs of all lines at once and no live variants for a new cart', async () => {
    const { quote, packs, liveVariants } = setUpPacks();

    await quote(cartOf({ variantId: '11', quantity: 1 }, packLine(RED), packLine(BLUE)));

    expect(packs.asked).toEqual([['11', PACK]]);
    expect(liveVariants.asked).toEqual([]);
  });
});

describe('PricingService: contents an order already has', () => {
  const acceptedContents = [{ variantId: PACK, contents: GONE }];

  it('are not compared with the pack of today', async () => {
    const { service, ctx, liveVariants } = setUpPacks();

    const answer = await service.quoteForScope(ctx, scopeA, cartOf(packLine(GONE)), {
      ...STAFF_QUOTE_OPTIONS,
      acceptedContents,
    });

    expect(answer).toMatchObject({ available: true, packProblems: [] });
    expect(liveVariants.asked).toEqual([['33']]);
  });

  it('are not available once a variant in them cannot be sent', async () => {
    const { service, ctx, liveVariants } = setUpPacks();
    liveVariants.retired.add('33');

    const answer = await service.quoteForScope(ctx, scopeA, cartOf(packLine(GONE)), {
      ...STAFF_QUOTE_OPTIONS,
      acceptedContents,
    });

    expect(answer).toMatchObject({ quoteToken: null, packProblems: [{ variantId: PACK, reason: 'not-available' }] });
  });

  it('let no other contents pass', async () => {
    const { service, ctx } = setUpPacks();

    const answer = await service.quoteForScope(ctx, scopeA, cartOf(packLine([{ variantId: '34', quantity: 1 }])), {
      ...STAFF_QUOTE_OPTIONS,
      acceptedContents,
    });

    expect(answer.packProblems).toEqual([{ variantId: PACK, reason: 'pack-changed' }]);
  });

  it('cannot be named by a request', async () => {
    const { quote } = setUpPacks();
    const forged = { ...cartOf({ ...packLine(GONE), acceptedContents } as never), acceptedContents };

    const answer = await quote(forged);

    expect(answer.packProblems).toEqual([{ variantId: PACK, reason: 'pack-changed' }]);
  });
});

describe('PricingService.repriceOrder: packs', () => {
  const change = (next: QuoteRequestInput) => ({
    current: cartOf(packLine(GONE)),
    next,
    storedTotal: 2_400,
    orderUsage: { offerIds: [], codes: [] },
  });

  it('does not check the cart the order has', async () => {
    const { service, ctx } = setUpPacks();

    const result = await service.repriceOrder(ctx, change(cartOf(packLine(RED, 2))));

    expect(result).toMatchObject({ available: true, delta: 2_400 });
  });

  it('refuses a changed cart whose pack does not fit, and says why', async () => {
    const { service, ctx } = setUpPacks();

    const result = await service.repriceOrder(ctx, change(cartOf(packLine(RED), packLine(GONE))));

    expect(result).toMatchObject({
      available: false,
      unavailableVariantIds: [],
      packProblems: [{ variantId: PACK, reason: 'pack-changed' }],
      after: { available: false, quoteToken: null },
    });
  });

  it('lets the changed cart keep the contents the order has', async () => {
    const { service, ctx } = setUpPacks();
    const acceptedContents = [{ variantId: PACK, contents: GONE }];

    const result = await service.repriceOrder(ctx, { ...change(cartOf(packLine(GONE, 2))), acceptedContents });

    expect(result.available).toBe(true);
  });
});

describe('PricingService: a pack an offer still names as add-on', () => {
  it('refuses it with its own reason, prices the other add-on and signs the quote', async () => {
    // Arrange
    const { quote, seed } = setUpPacks();
    const offer = anActiveOffer({
      kind: 'addon',
      config: anAddonConfig(),
      targets: ['12', PACK].map((refId) => ({ role: 'addon' as const, refType: 'variant' as const, refId })),
    });
    seed(scopeA, offer);
    const addons = [PACK, '12'].map((variantId) => ({ offerId: offer.id, variantId, quantity: 1 }));

    // Act
    const answer = await quote(aRequest(1, { addons }));

    // Assert
    expect(answer).toMatchObject({
      available: true,
      packProblems: [],
      rejectedAddons: [{ offerId: offer.id, variantId: PACK, reason: 'pack_unsupported' }],
    });
    expect(answer.lines.map(({ variantId }) => variantId)).toEqual(['11', '12']);
    expect(answer.quoteToken).not.toBeNull();
  });
});
