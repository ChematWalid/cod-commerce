import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import type { ProductEventsPort } from '../../domain/ports/product-events.port';
import { CatalogProductNews } from '../../infrastructure/catalog-product-news';
import type { PacksHoldingReader } from '../../infrastructure/packs-holding.reader';
import { scopeA } from '../support/builders';

const CTX = {} as RequestContext;
const RED = { productId: '1', variantId: '41' };
const BLUE = { productId: '1', variantId: '42' };
const CAP = { productId: '2', variantId: '43' };

function newsOver(unitsNeeded: Readonly<Record<string, number>> = {}) {
  const told: string[] = [];
  const events: ProductEventsPort = {
    publish: (_ctx, _scope, productId) => {
      told.push(productId);
      return Promise.resolve();
    },
  };
  const unitsNeededOf = vi.fn<PacksHoldingReader['unitsNeededOf']>(() =>
    Promise.resolve(new Map(Object.entries(unitsNeeded))),
  );
  const news = new CatalogProductNews(events, { unitsNeededOf });
  return { news, told, unitsNeededOf };
}

describe('telling the shop of a stock change (D6715)', () => {
  it('tells each product once, by the most units a pack needs of the variant that moved', async () => {
    const { news, told, unitsNeededOf } = newsOver({ 41: 4, 42: 4 });

    await news.stockChanged(CTX, scopeA, [
      { ...RED, before: 4, after: 3 },
      { ...BLUE, before: 4, after: 2 },
      { ...CAP, before: 4, after: 3 },
    ]);

    expect(told).toEqual(['1']);
    expect(unitsNeededOf).toHaveBeenCalledExactlyOnceWith(CTX, scopeA, ['41', '42', '43']);
  });

  it('tells a product in no pack when its last unit goes', async () => {
    const { news, told } = newsOver();

    await news.stockChanged(CTX, scopeA, [
      { ...RED, before: 2, after: 1 },
      { ...CAP, before: 1, after: 0 },
    ]);

    expect(told).toEqual(['2']);
  });

  it('reads and tells nothing when no units on sale moved', async () => {
    const { news, told, unitsNeededOf } = newsOver({ 41: 4 });

    await news.stockChanged(CTX, scopeA, [{ ...RED, before: -2, after: 0 }]);

    expect(told).toEqual([]);
    expect(unitsNeededOf).not.toHaveBeenCalled();
  });
});
