import { describe, expect, it } from 'vitest';
import { isStorePagePath } from '../../src/tenancy/store-page-path';

describe('isStorePagePath', () => {
  it.each(['/', '/products', '/search', '/search/', '/cart', '/checkout', '/success', '/robots.txt', '/sitemap.xml'])(
    'knows the page %s',
    (path) => {
      expect(isStorePagePath(path)).toBe(true);
    },
  );

  it.each(['/product/linen-shirt', '/category/shirts', '/product/%D8%A7/'])('knows the slug page %s', (path) => {
    expect(isStorePagePath(path)).toBe(true);
  });

  it.each(['/no-such-page', '/product', '/category/', '/product/a/b', '/carts', '/missing'])(
    'has no page for %s',
    (path) => {
      expect(isStorePagePath(path)).toBe(false);
    },
  );
});
