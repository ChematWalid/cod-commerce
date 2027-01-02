import type { AgreedLine, PackedUnits, QuoteRequestInput } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { NOTHING_HELD } from '../../domain/kept-lines';
import type { PackPosition } from '../../domain/ports/pack-options.port';
import { anAddonConfig } from '../support/addon';
import { anActiveOffer, scopeA } from '../support/offer-records';
import { aRequest, setUpPricing } from '../support/pricing-service';

const SHIRT = '99';
const CAP = '12';
const PACK = '90';
const RED: PackedUnits[] = [{ variantId: '31', quantity: 1 }];
const ONLY_RED: readonly PackPosition[] = [
  { productId: '3', quantity: 1, isOpen: false, choices: [{ variantId: '31' }] },
];

const aHeldShirt = (over: Partial<AgreedLine> = {}): AgreedLine => ({
  ...{ variantId: SHIRT, productId: '5', quantity: 2, agreedPrice: 1_500, contents: null },
  ...over,
});
const aHeldPack = (over: Partial<AgreedLine> = {}): AgreedLine =>
  aHeldShirt({ variantId: PACK, productId: '9', agreedPrice: 2_000, contents: RED, ...over });
const cartOf = (...lines: QuoteRequestInput['lines']): QuoteRequestInput => aRequest(1, { lines });
const shirts = (quantity: number) => ({ variantId: SHIRT, quantity });
const packs = (quantity: number) => ({ variantId: PACK, quantity, contents: RED });
const aCap = { variantId: CAP, quantity: 1 };

function setUpKept() {
  const pricing = setUpPricing();
  const reprice = (next: QuoteRequestInput, own: readonly AgreedLine[], merged: readonly AgreedLine[] = []) =>
    pricing.service.repriceOrder(pricing.stores.contextOf(scopeA), {
      current: cartOf(shirts(2), aCap),
      next,
      storedTotal: 6_000,
      orderUsage: { offerIds: [], codes: [] },
      acceptedContents: [{ variantId: PACK, contents: RED }],
      held: { ...NOTHING_HELD, own, merged },
    });
  return { ...pricing, reprice };
}

describe('PricingService.repriceOrder: products no longer sold', () => {
  it('keeps a disabled product at the price agreed, beside one at the price of today', async () => {
    const { reprice, liveVariants } = setUpKept();
    liveVariants.existing.add(SHIRT);

    const result = await reprice(cartOf(shirts(1), aCap), [aHeldShirt()]);

    expect(result).toMatchObject({ available: true, drift: null, delta: -1_500, after: { total: 4_500 } });
    expect(result.after.lines[0]).toMatchObject({ variantId: SHIRT, productId: '5', originalPrice: 1_500 });
  });

  it('keeps a deleted product unchanged, and refuses fewer of it', async () => {
    const { reprice } = setUpKept();

    const unchanged = await reprice(cartOf(shirts(2)), [aHeldShirt()]);
    const fewer = await reprice(cartOf(shirts(1)), [aHeldShirt()]);

    expect(unchanged).toMatchObject({ available: true, after: { total: 3_000 } });
    expect(fewer).toMatchObject({
      available: false,
      lineProblems: [{ variantId: SHIRT, reason: 'not-available' }],
    });
  });

  it('refuses more units of a disabled product than the order holds', async () => {
    const { reprice, liveVariants } = setUpKept();
    liveVariants.existing.add(SHIRT);

    const result = await reprice(cartOf(shirts(3)), [aHeldShirt()]);

    expect(result).toMatchObject({ available: false, lineProblems: [{ variantId: SHIRT, reason: 'not-available' }] });
  });

  it('gives the offers of today on the price agreed', async () => {
    const { reprice, seed } = setUpKept();
    seed(scopeA, anActiveOffer({ kind: 'order_discount', config: { valueType: 'percent', value: 10 } }));

    const result = await reprice(cartOf(shirts(2)), [aHeldShirt()]);

    expect(result.after.total).toBe(2_700);
  });

  it('prices a merge of two agreed prices at the lower one', async () => {
    const { reprice, liveVariants } = setUpKept();
    liveVariants.existing.add(SHIRT);

    const result = await reprice(cartOf(shirts(3)), [aHeldShirt()], [aHeldShirt({ quantity: 1, agreedPrice: 1_400 })]);

    expect(result).toMatchObject({ available: true, after: { total: 4_200 } });
  });

  it('uses the price of today for a product still on sale, whatever was agreed', async () => {
    const { reprice, liveVariants } = setUpKept();

    const result = await reprice(cartOf(aCap), [aHeldShirt({ variantId: CAP, quantity: 1, agreedPrice: 100 })]);

    expect(result.after.total).toBe(3_000);
    expect(liveVariants.askedToExist).toEqual([]);
  });

  it('asks nothing more about a product that is taken out', async () => {
    const { reprice, liveVariants } = setUpKept();

    const result = await reprice(cartOf(aCap), [aHeldShirt()]);

    expect(result.available).toBe(true);
    expect(liveVariants.askedToExist).toEqual([]);
  });
});

describe('PricingService.repriceOrder: packs of products no longer sold', () => {
  it('keeps a pack with a disabled product at its price of today, and refuses one more', async () => {
    const { reprice, liveVariants, packs: options } = setUpKept();
    options.packs.set(PACK, []);
    liveVariants.retired.add('31');
    liveVariants.existing.add('31');

    const kept = await reprice(cartOf(packs(1)), [aHeldPack()]);
    const more = await reprice(cartOf(packs(3)), [aHeldPack()]);

    expect(kept).toMatchObject({ available: true, after: { total: 2_400 } });
    expect(more).toMatchObject({ available: false, lineProblems: [{ variantId: PACK, reason: 'not-available' }] });
  });

  it('keeps a pack with a deleted product only unchanged', async () => {
    const { reprice, liveVariants, packs: options } = setUpKept();
    options.packs.set(PACK, ONLY_RED);
    liveVariants.retired.add('31');

    const answers = [
      await reprice(cartOf(packs(2)), [aHeldPack()]),
      await reprice(cartOf(packs(1)), [aHeldPack()]),
      await reprice(cartOf(packs(3)), [aHeldPack()]),
    ];

    expect(answers.map(({ available }) => available)).toEqual([true, false, false]);
  });

  it('keeps a disabled pack at the price agreed, and refuses another choice in it', async () => {
    const { reprice, liveVariants } = setUpKept();
    const pack = '91';
    liveVariants.existing.add(pack);
    const own = [aHeldPack({ variantId: pack })];
    const [red, blue] = ['31', '32'].map((variantId) => ({
      ...{ variantId: pack, quantity: 1, contents: [{ variantId, quantity: 1 }] },
    }));
    if (red === undefined || blue === undefined) throw new Error('no lines');

    const kept = await reprice(cartOf(red), own);
    const another = await reprice(cartOf(red, blue), own);

    expect(kept).toMatchObject({ available: true, after: { total: 2_000 } });
    expect(another).toMatchObject({ available: false, lineProblems: [{ variantId: pack, reason: 'not-available' }] });
  });

  it('still counts the units of a kept pack towards the size of the order', async () => {
    const { reprice, liveVariants } = setUpKept();
    liveVariants.existing.add(SHIRT);
    const contents = [{ variantId: '31', quantity: 99 }];

    const result = await reprice(cartOf({ variantId: SHIRT, quantity: 51, contents }), [
      aHeldShirt({ quantity: 51, contents }),
    ]);

    expect(result).toMatchObject({ available: false, lineProblems: [{ variantId: SHIRT, reason: 'too-many-units' }] });
  });
});

describe('PricingService.repriceOrder: add-ons of products no longer sold', () => {
  const setUpAddon = () => {
    const kept = setUpKept();
    const offer = anActiveOffer({
      kind: 'addon',
      config: anAddonConfig({ price: { mode: 'fixed', value: 1_200 } }),
      targets: [{ role: 'addon', refType: 'variant', refId: SHIRT }],
    });
    kept.seed(scopeA, offer);
    const cart = aRequest(1, { lines: [aCap], addons: [{ offerId: offer.id, variantId: SHIRT, quantity: 1 }] });
    const repriceWith = (agreedPrice: number | null) =>
      kept.service.repriceOrder(kept.stores.contextOf(scopeA), {
        ...{ current: cart, next: cart, storedTotal: 3_000, orderUsage: { offerIds: [offer.id], codes: [] } },
        held: {
          ...NOTHING_HELD,
          addons:
            agreedPrice === null ? [] : [{ offerId: offer.id, variantId: SHIRT, productId: '5', agreedPrice }],
        },
      });
    return { repriceWith };
  };

  it.each([0, 900])('keeps one at the %i it was agreed for, not at what the offer asks today', async (agreed) => {
    const result = await setUpAddon().repriceWith(agreed);

    expect(result).toMatchObject({ available: true, drift: null, delta: agreed, after: { rejectedAddons: [] } });
    expect(result.after.lines[1]).toMatchObject({ variantId: SHIRT, productId: '5', unitPrice: agreed });
  });

  it('drops one the order does not hold', async () => {
    const result = await setUpAddon().repriceWith(null);

    expect(result.after.rejectedAddons).toMatchObject([{ variantId: SHIRT, reason: 'unavailable' }]);
  });
});
