import { STOREFRONT_PAGE_PATHS } from '@cod/shared';

/** The store page a buyer path the storefront has no route for is shown: the store's own 404 (#460). */
export const STORE_NOT_FOUND_PAGE_PATH = '/missing';

const { product, category, ...singlePages } = STOREFRONT_PAGE_PATHS;

/** Buyer paths served as they are: the pages without a slug and the store's SEO files. */
const EXACT_PATHS: ReadonlySet<string> = new Set([...Object.values(singlePages), '/robots.txt', '/sitemap.xml']);

/** Pages that take exactly one slug segment. */
const SLUG_PAGE = new RegExp(`^(?:${product}|${category})/[^/]+$`);

/**
 * Whether the storefront has a route for a buyer `pathname` (a trailing slash ignored). Any other path gets the
 * store's own not-found page with status 404; an unknown slug on a known page still gets the soft 404 (D3202).
 */
export function isStorePagePath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  return EXACT_PATHS.has(path) || SLUG_PAGE.test(path);
}
