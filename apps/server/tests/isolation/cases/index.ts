import type { IsolationCase } from '../matrix';
import { CATALOG_MEDIA_CASES } from './catalog-media';
import { DELIVERY_PRICING_CASES } from './delivery-pricing';
import { CATALOG_PRODUCT_CASES } from './catalog-products';
import { CATALOG_SOLD_OUT_CASES } from './catalog-sold-out';
import { CATALOG_STOCK_CASES } from './catalog-stock';
import { CATALOG_SWEEP_CASES } from './catalog-sweep';
import { CATALOG_TAXONOMY_CASES } from './catalog-taxonomy';
import { COLLECTION_LIST_CASES } from './collections-lists';
import { COLLECTION_STOCK_CASES } from './collections-stock';
import { COLLECTION_SWEEP_CASES } from './collections-sweep';
import { OFFERS_SWEEP_CASES } from './offers-sweep';
import { ORDER_OPS_CASES } from './order-ops';
import { IMPORT_EXPORT_CASES } from './import-export';
import { PACKS_CASES } from './packs';
import { TEAM_CASES } from './team';
import { ACCOUNT_CASES } from './account';
import { PLATFORM_CASES } from './platform';
import { MEMBER_ACTIVITY_CASES } from './rbac-members';
import { ROLE_CASES } from './rbac-roles';
import { STOCK_READ_CASES } from './stock-reads';
import { STOCK_WRITE_CASES } from './stock-writes';
import { TENANCY_CASES } from './tenancy';
import { TENANCY_WRITE_CASES } from './tenancy-writes';
import { OFFERS_COLLECTION_TARGET_CASES } from './offers-collection-targets';

/** Every cell of the P1 isolation matrix, grouped by the plugin that owns the endpoint. */
export const ISOLATION_CASES: readonly IsolationCase[] = [
  ...TENANCY_CASES,
  ...TENANCY_WRITE_CASES,
  ...ROLE_CASES,
  ...MEMBER_ACTIVITY_CASES,
  ...PLATFORM_CASES,
  ...ACCOUNT_CASES,
  ...STOCK_READ_CASES,
  ...STOCK_WRITE_CASES,
  ...TEAM_CASES,
];

/**
 * Every cell of the P2 isolation matrix (P2.S1 catalog, D2115; P2.S3 collections; P2.S5 offers endpoints). Kept apart from {@link ISOLATION_CASES}, which the P1
 * suite runs unchanged (its `stock.products` cell stays FORBIDDEN, D2101).
 * P2.S2 adds the packs, import and export cells (D2278).
 */
export const P2_ISOLATION_CASES: readonly IsolationCase[] = [
  ...CATALOG_PRODUCT_CASES,
  ...CATALOG_TAXONOMY_CASES,
  ...CATALOG_MEDIA_CASES,
  ...CATALOG_SWEEP_CASES,
  ...CATALOG_STOCK_CASES,
  ...CATALOG_SOLD_OUT_CASES,
  ...COLLECTION_SWEEP_CASES,
  ...COLLECTION_LIST_CASES,
  ...COLLECTION_STOCK_CASES,
  ...OFFERS_SWEEP_CASES,
  ...PACKS_CASES,
  ...IMPORT_EXPORT_CASES,
  ...OFFERS_COLLECTION_TARGET_CASES,
];

/**
 * Every cell of the P3 isolation matrix (P3.S1 delivery pricing): kept apart from {@link P2_ISOLATION_CASES}, whose
 * world seeds no fee group of its own.
 */
export const P3_ISOLATION_CASES: readonly IsolationCase[] = [...DELIVERY_PRICING_CASES];

/** Every cell of the P4 isolation matrix (P4.S1 order-ops): its world places an order in each business. */
export const P4_ISOLATION_CASES: readonly IsolationCase[] = [...ORDER_OPS_CASES];
