import type { PackedUnits, QuoteRequestInput } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { PUBLIC_QUOTE_OPTIONS, STAFF_QUOTE_OPTIONS } from '../../application/pricing.service';
import { scopeA } from '../support/offer-records';
import { aRequest, setUpPricing } from '../support/pricing-service';

const PACK = '90';
const RED: PackedUnits[] = [{ variantId: '31', quantity: 1 }];
const BLUE: PackedUnits[] = [{ variantId: '32', quantity: 1 }];
const GONE: PackedUnits[] = [{ variantId: '33', quantity: 1 }];

const packLine = (contents?: PackedUnits[]) => ({ variantId: PACK, quantity: 1, contents });
const cartOf = (...lines: QuoteRequestInput['lines']): QuoteRequestInput => aRequest(1, { lines });

function setUpPacks() {
  const pricing = setUpPricing();
  const choices = [{ variantId: '31' }, { variantId: '32' }];
  pricing.packs.packs.set(PACK, [{ productId: '3', quantity: 1, isOpen: true, choices }]);
  return { ...pricing, ctx: pricing.stores.contextOf(scopeA) };
}

describe('PricingService: which priced pack lines it tells', () => {
  const plain = { variantId: '12', quantity: 1 };
  const mixed = cartOf(packLine(RED), plain, packLine(GONE));
  const OK = [scopeA.storeId, PACK, 'ok'];
  const CHANGED = [scopeA.storeId, PACK, 'pack_changed'];

  it.each([
    ['every one of a quote', 'all', [OK, CHANGED]],
    ['only the refused ones when a cart is priced again', 'refused', [CHANGED]],
    ['none when nobody asked', undefined, []],
  ] as const)('%s', async (_what, packLines, told) => {
    const { service, ctx, packLinesTold } = setUpPacks();
    const options = packLines === undefined ? STAFF_QUOTE_OPTIONS : { ...STAFF_QUOTE_OPTIONS, packLines };

    await service.quoteForScope(ctx, scopeA, mixed, options);

    expect(packLinesTold).toEqual(told);
  });

  it.each([
    ['pack_changed', true],
    ['sold_out', false],
  ] as const)('a buyer refused for a packed product once, as %s', async (outcome, isOpen) => {
    const { service, ctx, packs, stockProblems, packLinesTold } = setUpPacks();
    const choices = isOpen ? [{ variantId: '31' }, { variantId: '32' }] : [{ variantId: '31' }];
    packs.packs.set(PACK, [{ productId: '3', quantity: 1, isOpen, choices }]);
    stockProblems.push({ variantId: '31', reason: 'sold-out' });

    await service.quoteForScope(ctx, scopeA, cartOf(packLine(RED)), { ...PUBLIC_QUOTE_OPTIONS, packLines: 'refused' });

    expect(packLinesTold).toEqual([[scopeA.storeId, PACK, outcome]]);
  });

  it('the refused ones of an order as it is changed, never those it has', async () => {
    const { service, ctx, packLinesTold } = setUpPacks();
    const change = (next: QuoteRequestInput) =>
      service.repriceOrderForScope(ctx, scopeA, {
        current: cartOf(packLine(GONE)),
        next,
        storedTotal: 2_400,
        orderUsage: { offerIds: [], codes: [] },
      });

    await change(cartOf(packLine(BLUE)));
    await change(cartOf(packLine()));

    expect(packLinesTold).toEqual([[scopeA.storeId, PACK, 'choice_needed']]);
  });
});
