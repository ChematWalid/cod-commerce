import { join } from 'node:path';
import { DASHBOARD_BASE_PATH } from '../../src/config/dashboard-route';
import { DEV_API_PORT } from '../../src/config/ports';
import { PRODUCT_EDITOR_TEST_ID, PRODUCT_LIST_TEST_ID } from '@cod/plugin-catalog';
import { CATALOG_IMPORT_PAGE_TEST_ID } from '@cod/plugin-catalog-import';
import { TRACKING_PAGE_TEST_ID } from '@cod/plugin-tracking';
import { RETURNS_PAGE_TEST_ID } from '@cod/plugin-returns';
import {
  INVENTORY_BUY_PRICES_PAGE_TEST_ID,
  INVENTORY_MISSING_PAGE_TEST_ID,
  INVENTORY_MOVEMENTS_PAGE_TEST_ID,
  INVENTORY_PACKAGING_PAGE_TEST_ID,
  INVENTORY_STOCK_PAGE_TEST_ID,
} from '@cod/plugin-inventory';
import { FINANCE_COSTS_PAGE_TEST_ID, FINANCE_WALLETS_PAGE_TEST_ID } from '@cod/plugin-finance';
import { BUSINESS_CARD_TEST_ID, SETTINGS_PATH } from '@cod/plugin-merchant-shell';
import { COLLECTION_EDITOR_TEST_ID, COLLECTION_LIST_TEST_ID } from '@cod/plugin-collections-rules';
import { OFFER_EDITOR_TEST_ID, OFFER_LIST_TEST_ID } from '@cod/plugin-offers';
import { ORDER_CREATE_TEST_ID, ORDER_DETAIL_TEST_ID, ORDER_EDIT_TEST_ID } from '@cod/shared';
import {
  PROFIT_ADS_PAGE,
  PROFIT_PRODUCTS_PAGE,
  PROFIT_REPORT_PAGE_TEST_ID,
  PROFIT_WILAYAS_PAGE,
} from '@cod/plugin-profit';
import { SIMULATOR_PAGE_TEST_ID } from '@cod/plugin-simulator';
import { PRICING_EDITOR_TEST_ID, PRICING_LIST_TEST_ID } from '@cod/plugin-delivery-pricing';

/** A dashboard page the RTL browser test opens in Arabic and in English. */
export interface DashboardPageUnderTest {
  /** The route below the dashboard base, e.g. `/settings`. */
  readonly path: string;
  /** The `data-testid` that marks the page as rendered. */
  readonly readyTestId: string;
  /** The screenshot name part: `dashboard-<slug>-<lang>.png`. */
  readonly slug: string;
}

/** Every page the RTL check covers (ADR 0010: RTL is verified on every page we expose). New pages append here. */
export const DASHBOARD_PAGES_UNDER_TEST: readonly DashboardPageUnderTest[] = [
  { path: '/stores/active/products', readyTestId: PRODUCT_LIST_TEST_ID, slug: 'products' },
  { path: '/stores/active/products/new', readyTestId: PRODUCT_EDITOR_TEST_ID, slug: 'product-editor' },
  { path: SETTINGS_PATH, readyTestId: BUSINESS_CARD_TEST_ID, slug: 'settings' },
  { path: '/stores/active/collections', readyTestId: COLLECTION_LIST_TEST_ID, slug: 'collections' },
  { path: '/stores/active/collections/new', readyTestId: COLLECTION_EDITOR_TEST_ID, slug: 'collection-editor' },
  { path: '/stores/active/offers', readyTestId: OFFER_LIST_TEST_ID, slug: 'offers' },
  { path: '/stores/active/offers/new?type=quantity', readyTestId: OFFER_EDITOR_TEST_ID, slug: 'offer-editor' },
  { path: '/stores/active/products/import', readyTestId: CATALOG_IMPORT_PAGE_TEST_ID, slug: 'product-import' },
  { path: '/delivery?tab=pricing', readyTestId: PRICING_LIST_TEST_ID, slug: 'delivery-pricing' },
  { path: '/stores/active/delivery/pricing/new', readyTestId: PRICING_EDITOR_TEST_ID, slug: 'delivery-pricing-editor' },
  // An id no order has: the page frame, title and its not-found state render in both languages (a real order is Task 14).
  { path: '/cod-orders/1', readyTestId: ORDER_DETAIL_TEST_ID, slug: 'order-detail' },
  { path: '/cod-orders/create', readyTestId: ORDER_CREATE_TEST_ID, slug: 'order-create' },
  // Same stand-in id as the detail: the frame, title and not-found state of the edit page render in both languages.
  { path: '/cod-orders/1/edit', readyTestId: ORDER_EDIT_TEST_ID, slug: 'order-edit' },
  { path: '/tracking', readyTestId: TRACKING_PAGE_TEST_ID, slug: 'tracking' },
  { path: '/tracking/returns', readyTestId: RETURNS_PAGE_TEST_ID, slug: 'returns' },
  { path: '/inventory', readyTestId: INVENTORY_STOCK_PAGE_TEST_ID, slug: 'inventory' },
  { path: '/inventory/movements', readyTestId: INVENTORY_MOVEMENTS_PAGE_TEST_ID, slug: 'inventory-movements' },
  { path: '/inventory/packaging', readyTestId: INVENTORY_PACKAGING_PAGE_TEST_ID, slug: 'inventory-packaging' },
  { path: '/inventory/missing', readyTestId: INVENTORY_MISSING_PAGE_TEST_ID, slug: 'inventory-missing' },
  { path: '/inventory/buy-prices', readyTestId: INVENTORY_BUY_PRICES_PAGE_TEST_ID, slug: 'inventory-buy-prices' },
  { path: '/finance', readyTestId: PROFIT_REPORT_PAGE_TEST_ID, slug: 'profit-report' },
  { path: '/finance/products', readyTestId: PROFIT_PRODUCTS_PAGE.testId, slug: 'profit-products' },
  { path: '/finance/wilayas', readyTestId: PROFIT_WILAYAS_PAGE.testId, slug: 'profit-wilayas' },
  { path: '/finance/ads', readyTestId: PROFIT_ADS_PAGE.testId, slug: 'profit-ads' },
  { path: '/finance/costs', readyTestId: FINANCE_COSTS_PAGE_TEST_ID, slug: 'costs' },
  { path: '/finance/wallets', readyTestId: FINANCE_WALLETS_PAGE_TEST_ID, slug: 'wallets' },
  { path: '/finance/study', readyTestId: SIMULATOR_PAGE_TEST_ID, slug: 'product-study' },
];

/** The dashboard of a host-run api (`pnpm --filter @cod/server dev`). */
const DEFAULT_DASHBOARD_URL = `http://localhost:${String(DEV_API_PORT)}${DASHBOARD_BASE_PATH}`;

/** The git-ignored folder of this package that receives the screenshots. */
const DEFAULT_SCREENSHOT_DIR = join(__dirname, '../../test-results');

/** The dashboard base URL under test, without a trailing slash (`DASHBOARD_URL`). */
export const DASHBOARD_URL = (process.env['DASHBOARD_URL'] ?? DEFAULT_DASHBOARD_URL).replace(/\/$/, '');

/** Where the screenshots go (`SCREENSHOT_DIR`). */
export const SCREENSHOT_DIR = process.env['SCREENSHOT_DIR'] ?? DEFAULT_SCREENSHOT_DIR;
