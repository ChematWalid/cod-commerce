import { CATALOG_ERROR_CODES } from '@cod/shared';
import type { RouteEntry } from './registry-calls';
import { MEDIA_ROUTES } from './media-registry';
import { SOLD_OUT_ROUTES } from './sold-out-registry';
import { TAXONOMY_ROUTES } from './taxonomy-registry';

const productUrl =
  (suffix = '') =>
  (ids: { readonly productId: string }): string =>
    `/catalog/products/${ids.productId}${suffix}`;

/** Every REST route the plugin's controllers declare. */
export const ROUTE_REGISTRY: readonly RouteEntry[] = [
  {
    method: 'GET',
    route: '/catalog/products',
    access: 'catalog.products.view',
    foreign: 'own-only',
    url: (ids) => `/catalog/products?collectionId=${ids.collectionId}`,
  },
  {
    method: 'GET',
    route: '/catalog/products/slug-availability',
    access: 'catalog.products.view',
    foreign: 'own-only',
    url: () => '/catalog/products/slug-availability?slug=synthetic-target-slug',
  },
  {
    method: 'GET',
    route: '/catalog/products/:id',
    access: 'catalog.products.view',
    foreign: 'not-found',
    url: productUrl(),
  },
  {
    method: 'POST',
    route: '/catalog/products',
    access: 'catalog.products.create',
    foreign: 'not-found',
    notFound: CATALOG_ERROR_CODES.COLLECTION_NOT_FOUND,
    url: () => '/catalog/products',
    body: (ids) => ({ title: 'Synthetic product', status: 'active', price: 100, collectionIds: [ids.collectionId] }),
  },
  {
    method: 'PATCH',
    route: '/catalog/products/:id',
    access: 'catalog.products.edit',
    foreign: 'not-found',
    url: productUrl(),
    body: () => ({ label: 'Synthetic' }),
  },
  {
    method: 'POST',
    route: '/catalog/products/:id/status',
    access: 'catalog.products.edit',
    foreign: 'not-found',
    url: productUrl('/status'),
    body: () => ({ status: 'draft' }),
  },
  {
    method: 'DELETE',
    route: '/catalog/products/:id',
    access: 'catalog.products.delete',
    foreign: 'not-found',
    url: productUrl(),
  },
  {
    method: 'GET',
    route: '/catalog/packs/:variantId/options',
    access: ['catalog.products.view', 'orders.create', 'orders.items.edit'],
    foreign: 'not-found',
    idField: 'variantId',
    url: (ids) => `/catalog/packs/${ids.variantId}/options`,
  },
  ...TAXONOMY_ROUTES,
  ...MEDIA_ROUTES,
  ...SOLD_OUT_ROUTES,
];
