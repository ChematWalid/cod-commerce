import { costProductsQuerySchema, FINANCE_ERROR_CODES as C, PRODUCT_SEARCH_MAX } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { CostProductsService } from '../../application/costs/cost-products.service';
import { costWorld } from '../fakes/cost-world';
import { CALLER } from '../fakes/wallet-world';

const SCOPE = CALLER.scope;
const PRODUCTS = ['9', '8', '7'].map((id) => ({ id, name: `Product ${id}`, storeId: '5' }));

function search() {
  const { ports } = costWorld();
  const page = vi.fn((_scope: unknown, { limit }: { readonly limit: number }) =>
    Promise.resolve(PRODUCTS.slice(0, limit)),
  );
  return { page, service: new CostProductsService({ ...ports, productSearch: { page } }) };
}

describe('a page of the products a cost may be for', () => {
  it('goes on after its last product only when there is another one', async () => {
    const { service } = search();

    expect(await service.page(SCOPE, { limit: 2 })).toEqual({ rows: PRODUCTS.slice(0, 2), next: PRODUCTS[1] });
    expect(await service.page(SCOPE, { limit: 3 })).toEqual({ rows: PRODUCTS, next: null });
  });

  it('reads nothing for a store the business does not have', async () => {
    const { service, page } = search();

    await expect(service.page(SCOPE, { storeId: '77', limit: 2 })).rejects.toMatchObject({ code: C.STORE_NOT_FOUND });
    expect(page).not.toHaveBeenCalled();
  });
});

describe('the text of a product search', () => {
  it.each([
    ['  ساعة  ', 'ساعة'],
    ['   ', ''],
    ['50%_\\', '50%_\\'],
    ['x'.repeat(PRODUCT_SEARCH_MAX), 'x'.repeat(PRODUCT_SEARCH_MAX)],
  ])('is read without the blanks around it: %j', (q, read) => {
    expect(costProductsQuerySchema.parse({ q }).q).toBe(read);
  });

  it.each(['a\u0000b', 'a\nb', 'x'.repeat(PRODUCT_SEARCH_MAX + 1)])('is refused when it is no line of text', (q) => {
    expect(costProductsQuerySchema.safeParse({ q }).success).toBe(false);
  });
});
