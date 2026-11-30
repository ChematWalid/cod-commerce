import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isStorePagePath, STORE_NOT_FOUND_PAGE_PATH } from '../../src/tenancy/store-page-path';

/**
 * The store's route folder (`%5Ft`, escaped once more for the URL): every page or route under it is a buyer path the
 * proxy must let through.
 */
const STORE_ROUTES = fileURLToPath(new URL('../../app/%255Ft/[locale]/[storeId]/[binding]', import.meta.url));

/** A buyer path of every page and route file under the store folder, a dynamic segment filled with a sample slug. */
function storeRoutePaths(): string[] {
  return readdirSync(STORE_ROUTES, { recursive: true, encoding: 'utf8' })
    .filter((file) => /(?:^|\/)(?:page\.tsx|route\.ts)$/.test(file))
    .map((file) => `/${file.replace(/\/?(?:page\.tsx|route\.ts)$/, '')}`.replace(/\[[^\]]+\]/g, 'sample'));
}

describe('isStorePagePath', () => {
  it('lets through every page and route the storefront has, except the not-found page itself', () => {
    // Act
    const paths = storeRoutePaths();
    // Assert
    expect(paths.length).toBeGreaterThan(8);
    expect(paths.filter((path) => path !== STORE_NOT_FOUND_PAGE_PATH && !isStorePagePath(path))).toEqual([]);
  });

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
