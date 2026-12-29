import type { PackedUnits, QuoteRequestInput } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { PUBLIC_QUOTE_OPTIONS, STAFF_QUOTE_OPTIONS } from '../../application/pricing.service';
import { scopeA } from '../support/offer-records';
import { aRequest, setUpPricing } from '../support/pricing-service';

const PACK = '90';
const RED: PackedUnits[] = [{ variantId: '31', quantity: 1 }];
const BLUE: PackedUnits[] = [{ variantId: '32', quantity: 1 }];
const GONE: PackedUnits[] = [{ variantId: '33', quantity: 1 }];

const packLine = (contents: PackedUnits[], quantity = 1) => ({ variantId: PACK, quantity, contents });
const cartOf = (...lines: QuoteRequestInput['lines']): QuoteRequestInput => aRequest(1, { lines });

function setUpPacks() {
  const pricing = setUpPricing();
  const choices = [{ variantId: '31' }, { variantId: '32' }];
  pricing.packs.packs.set(PACK, [{ productId: '3', quantity: 1, isOpen: true, choices }]);
  return { ...pricing, ctx: pricing.stores.contextOf(scopeA) };
}

describe("PricingService: packs that hold what can't be ordered now", () => {
  it('asks for the units of a product alone and in packs as one sum, and names each line that takes it', async () => {
    const { service, ctx, stockProblems, stockAsked, packs } = setUpPacks();
    packs.packs.set(PACK, [
      { productId: '1', quantity: 1, isOpen: true, choices: [{ variantId: '11' }, { variantId: '32' }] },
    ]);
    const plainToo = { variantId: '11', reason: 'too-few-left' } as const;
    stockProblems.push(plainToo);
    const holding11 = [{ variantId: '11', quantity: 1 }];
    const cart = cartOf({ variantId: '11', quantity: 1 }, packLine(holding11, 2), packLine(BLUE));

    const buyers = await service.quoteForScope(ctx, scopeA, cart, PUBLIC_QUOTE_OPTIONS);
    const staffs = await service.quoteForScope(ctx, scopeA, cart, STAFF_QUOTE_OPTIONS);

    expect(stockAsked).toEqual([
      [
        scopeA,
        [
          ['11', 3],
          [PACK, 3],
          ['32', 1],
        ],
      ],
    ]);
    expect(buyers).toMatchObject({ available: false, quoteToken: null });
    expect(buyers.lineProblems).toEqual([plainToo, { variantId: PACK, reason: 'too-few-left', line: 1 }]);
    expect(staffs.lineProblems).toEqual([]);
  });

  it('leaves stock out when it is ignored, and still refuses contents that do not fit', async () => {
    const { service, ctx, stockProblems, stockAsked } = setUpPacks();
    stockProblems.push({ variantId: '31', reason: 'sold-out' });
    const options = { ...PUBLIC_QUOTE_OPTIONS, stockCheck: 'ignored' } as const;

    const answer = await service.quoteForScope(ctx, scopeA, cartOf(packLine(RED), packLine(GONE)), options);

    expect(answer.lineProblems).toEqual([{ variantId: PACK, reason: 'pack-changed', line: 1 }]);
    expect(stockAsked).toEqual([]);
  });

  it('never names the packed product that is sold out', async () => {
    const { service, ctx, stockProblems } = setUpPacks();
    stockProblems.push({ variantId: '31', reason: 'sold-out' });

    const answer = await service.quoteForScope(ctx, scopeA, cartOf(packLine(RED)), PUBLIC_QUOTE_OPTIONS);

    expect(answer.lineProblems).toEqual([{ variantId: PACK, reason: 'pack-changed', line: 0 }]);
    expect(JSON.stringify(answer)).not.toContain('"31"');
  });

  it('says only that the pack is sold out when the pack itself is stopped too', async () => {
    const { service, ctx, stockProblems } = setUpPacks();
    const stopped = { variantId: PACK, reason: 'sold-out' } as const;
    stockProblems.push(stopped, { variantId: '31', reason: 'sold-out' });

    const answer = await service.quoteForScope(ctx, scopeA, cartOf(packLine(RED)), PUBLIC_QUOTE_OPTIONS);

    expect(answer.lineProblems).toEqual([stopped]);
  });

  it('does not ask for the contents of a line it refuses', async () => {
    const { service, ctx, stockAsked } = setUpPacks();

    await service.quoteForScope(ctx, scopeA, cartOf(packLine(GONE)), PUBLIC_QUOTE_OPTIONS);

    expect(stockAsked).toEqual([[scopeA, [[PACK, 1]]]]);
  });
});
