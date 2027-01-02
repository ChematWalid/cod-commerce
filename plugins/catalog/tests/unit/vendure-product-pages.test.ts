import type { ListQueryBuilder, RequestContext } from '@vendure/core';
import { describe, expect, it, type Mock, vi } from 'vitest';
import { toCoreId } from '../../domain/core-id';
import { VendureProductPages } from '../../infrastructure/vendure-product-pages';
import { scopeA } from '../support/builders';

const ctx = { channelId: 7 } as RequestContext;
const FIRST = { skip: 0, take: 20 };

function pagesOver(ids: readonly number[] = []) {
  const page: Record<'andWhere' | 'getManyAndCount', Mock> & { readonly getMany: () => Promise<unknown> } = {
    andWhere: vi.fn<(where: string, parameters: object) => unknown>(() => page),
    getMany: () => Promise.resolve(ids.map((id) => ({ id }))),
    getManyAndCount: vi.fn(() => Promise.resolve([ids.map((id) => ({ id })), 42])),
  };
  const build = vi.fn<(...asked: unknown[]) => typeof page>(() => page);
  return { pages: new VendureProductPages({ build } as unknown as ListQueryBuilder), build, page };
}

describe("the pages of a store's products", () => {
  it('asks for the statuses of a public context among the products named (D2109)', async () => {
    const { pages, build } = pagesOver();

    await pages.idsOf(ctx, { ...FIRST, productIds: [toCoreId('1'), toCoreId('2')], statuses: ['active', 'hidden'] });

    expect(build.mock.calls[0]?.[1]).toMatchObject({
      filter: { id: { in: ['1', '2'] }, status: { in: ['active', 'hidden'] } },
    });
  });

  it("applies both a status and a public context's statuses, so a status cannot widen the context", async () => {
    const { pages, build } = pagesOver();

    await pages.idsOf(ctx, { ...FIRST, status: 'draft', statuses: ['active'] });

    expect(build.mock.calls[0]?.[1]).toMatchObject({ filter: { status: { eq: 'draft', in: ['active'] } } });
  });

  it("reads live products of the caller's channel and answers their ids with the total", async () => {
    const { pages, build, page } = pagesOver([9, 4]);

    const found = await pages.idsOf(ctx, FIRST);

    expect(found).toEqual({ ids: ['9', '4'], totalItems: 42 });
    expect(build.mock.calls[0]?.[2]).toMatchObject({
      ctx,
      channelId: 7,
      where: { deletedAt: expect.anything() as unknown },
    });
    expect(page.andWhere).not.toHaveBeenCalled();
  });

  it.each([true, false])('asks sold out = %s inside the query, of the store named, with no list of ids', async (is) => {
    const { pages, page } = pagesOver();

    await pages.idsOf(ctx, { ...FIRST, soldOut: { scope: scopeA, is } });

    expect(page.andWhere).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/"stock_level"[^]* = :isSoldOut$/), {
      isSoldOut: is,
      soldOutBusinessId: scopeA.businessId,
      soldOutStoreId: scopeA.storeId,
      soldOutChannelId: 7,
    });
  });

  it('walks on after the last product of the page before, counting nothing', async () => {
    const { pages, page } = pagesOver([32, 40]);

    const ids = await pages.idsAfter(ctx, { after: toCoreId('31'), take: 2 });

    expect(ids).toEqual(['32', '40']);
    expect(page.getManyAndCount).not.toHaveBeenCalled();

    expect(page.andWhere).toHaveBeenCalledExactlyOnceWith('"product"."id" > :after', { after: '31' });
  });

  it('reads nothing for an empty list of products', async () => {
    const { pages, build } = pagesOver();

    expect(await pages.idsOf(ctx, { ...FIRST, productIds: [] })).toEqual({ ids: [], totalItems: 0 });
    expect(build).not.toHaveBeenCalled();
  });
});
