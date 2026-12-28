/**
 * Every P1 table that holds one business's data, with the SQL that counts a business's rows in it. The census proves
 * the world gave both businesses something to steal before the matrix reaches for it. `custom_domain` (a stub
 * until P8.S9, no endpoint writes it) and `business_order_sequence` (written by the first order, P4) stay empty in
 * P1 and are left out; `inbound_webhook_key` is keyed by provider account, not by business. `salary_payment` stays empty:
 * only an active member other than the payer can be paid, and the only way to one is the invitation mail's token.
 */
const BY_BUSINESS = (table: string): string => `SELECT count(*)::int AS n FROM "${table}" WHERE "businessId" = $1`;

export const TENANT_TABLE_COUNTS = {
  business: 'SELECT count(*)::int AS n FROM "business" WHERE "id" = $1',
  administrator: 'SELECT count(*)::int AS n FROM "administrator" WHERE "customFieldsBusinessid" = $1',
  store: BY_BUSINESS('store'),
  business_role: BY_BUSINESS('business_role'),
  role_binding: BY_BUSINESS('role_binding'),
  member_role_assignment: BY_BUSINESS('member_role_assignment'),
  activity_log: BY_BUSINESS('activity_log'),
  tenant_secret: BY_BUSINESS('tenant_secret'),
  tenant_data_key: BY_BUSINESS('tenant_data_key'),
  feature_flag_override: `SELECT count(*)::int AS n FROM "feature_flag_override" WHERE "scope" = 'business' AND "scopeId" = $1`,
  inbound_webhook: BY_BUSINESS('inbound_webhook'),
  outbox_event: BY_BUSINESS('outbox_event'),
  outbox_delivery: BY_BUSINESS('outbox_delivery'),
  template_note: BY_BUSINESS('template_note'),
  team_member: BY_BUSINESS('team_member'),
  invitation: BY_BUSINESS('invitation'),
  commission_config: BY_BUSINESS('commission_config'),
} as const;

/**
 * The catalog tables (P2.S1, D2100): the P2 world seeds a row of each business in every one. Vendure's own product,
 * variant and asset tables carry no business column; their rows are reached through the catalog cases instead.
 */
export const CATALOG_TABLE_COUNTS = {
  catalog_brand: BY_BUSINESS('catalog_brand'),
  catalog_tag: BY_BUSINESS('catalog_tag'),
  catalog_product_tag: BY_BUSINESS('catalog_product_tag'),
  catalog_highlight: BY_BUSINESS('catalog_highlight'),
  catalog_product_highlight: BY_BUSINESS('catalog_product_highlight'),
  catalog_product_settings: BY_BUSINESS('catalog_product_settings'),
  catalog_product_collection: BY_BUSINESS('catalog_product_collection'),
  catalog_media: BY_BUSINESS('catalog_media'),
} as const;

/** The offers tables (P2.S4, D2405): the P2 world seeds an offer with a target and a code in each business. */
export const OFFERS_TABLE_COUNTS = {
  offers_offer: BY_BUSINESS('offers_offer'),
  offers_offer_target: BY_BUSINESS('offers_offer_target'),
  offers_code: BY_BUSINESS('offers_code'),
} as const;

/**
 * The collections tables (P2.S3, D2300): the P2 world seeds collections with rules and members in each business
 * through `createStoreCollection` (D2330).
 */
export const COLLECTIONS_TABLE_COUNTS = {
  collections_definition: BY_BUSINESS('collections_definition'),
  collections_member: BY_BUSINESS('collections_member'),
} as const;

/** The pack tables (P2.S2, D2202): the P2 world saves a pack with two components in each business. */
export const CATALOG_PACKS_TABLE_COUNTS = {
  catalog_pack: BY_BUSINESS('catalog_pack'),
  catalog_pack_component: BY_BUSINESS('catalog_pack_component'),
} as const;

/**
 * The import and export tables (P2.S2, D2210, D2211, D2214): the P2 world previews a spreadsheet import (its job and
 * rows), exports a product and imports a link (its job and the Draft's origin) in each business.
 */
export const CATALOG_IMPORT_TABLE_COUNTS = {
  catalog_import_job: BY_BUSINESS('catalog_import_job'),
  catalog_import_row: BY_BUSINESS('catalog_import_row'),
  catalog_export_job: BY_BUSINESS('catalog_export_job'),
  catalog_product_origin: BY_BUSINESS('catalog_product_origin'),
} as const;

/**
 * The delivery-pricing tables (P3.S1, D3125): the P3 world creates two groups with their wilaya rows and a commune
 * override on each business's first store. The geo tables are global reference data (D3103), outside the census.
 */
export const DELIVERY_PRICING_TABLE_COUNTS = {
  delivery_fee_group: BY_BUSINESS('delivery_fee_group'),
  delivery_fee_rate: BY_BUSINESS('delivery_fee_rate'),
  delivery_fee_commune_rate: BY_BUSINESS('delivery_fee_commune_rate'),
} as const;

/**
 * The storefront tables (P3.S2, D3205, D3220): the P3 world's products reach the per-store projection through the
 * outbox, and its first storefront search seeds the business's Darija synonyms. Only the P3 census expects them filled:
 * the P2 world never searches.
 */
export const STOREFRONT_TABLE_COUNTS = {
  storefront_product: BY_BUSINESS('storefront_product'),
  storefront_search_synonym: BY_BUSINESS('storefront_search_synonym'),
} as const;

/**
 * The order intake tables (P3.S4, ADR 0009 §9, D3411, D3422): the COD read model, its lines, the per-store status
 * counts, the held intakes, the abandoned checkouts and the flushed visits (D3417). The order intake P3 world places an
 * order and holds an intake in each business; the abandoned rows come from the storefront isolation cells
 * (`storefront-abandoned.ts`), the visitor rows from the page-view cells once the flush ran.
 */
export const ORDER_INTAKE_TABLE_COUNTS = {
  cod_order: BY_BUSINESS('cod_order'),
  cod_order_item: BY_BUSINESS('cod_order_item'),
  order_counter: BY_BUSINESS('order_counter'),
  intake_hold: BY_BUSINESS('intake_hold'),
  abandoned_checkout: BY_BUSINESS('abandoned_checkout'),
  visitor_session: BY_BUSINESS('visitor_session'),
  visitor_event: BY_BUSINESS('visitor_event'),
} as const;

/**
 * The order-ops tables (P4.S1, D4100, D4103): the business's cancel reasons, custom statuses and order settings, the
 * order comments, the partitioned timeline, the dashboard placements' idempotency keys (P4.S3, D4300), the manual
 * discounts (D4303) and custom order fields (D4307). Counted from P4 on; the P4 isolation world (Task 14) fills each.
 */
export const ORDER_OPS_TABLE_COUNTS = {
  cancel_reason: BY_BUSINESS('cancel_reason'),
  custom_status: BY_BUSINESS('custom_status'),
  order_settings: BY_BUSINESS('order_settings'),
  order_comment: BY_BUSINESS('order_comment'),
  order_event: BY_BUSINESS('order_event'),
  dashboard_order_request: BY_BUSINESS('dashboard_order_request'),
  order_manual_discount: BY_BUSINESS('order_manual_discount'),
  order_custom_field: BY_BUSINESS('order_custom_field'),
  // The order exports (P4.S2, D4207): the P4 world exports each business's first store.
  order_export_job: BY_BUSINESS('order_export_job'),
} as const;

/**
 * The spam tables (P4.S5, D4505, D4506; P4.S6, D4600): per-store settings and rules, and the business-wide block list,
 * trusted devices and never-hold numbers. Counted from P4 on; no P3 world fills them.
 */
export const SPAM_TABLE_COUNTS = {
  spam_settings: BY_BUSINESS('spam_settings'),
  spam_block: BY_BUSINESS('spam_block'),
  spam_trusted_device: BY_BUSINESS('spam_trusted_device'),
  spam_allowed_phone: BY_BUSINESS('spam_allowed_phone'),
  spam_rule: BY_BUSINESS('spam_rule'),
} as const;

/**
 * The distribution tables (P4.S4, D4405, D4406): the business-wide assignment settings and exception rules. Counted
 * from P4 on; no P3 world fills them.
 */
export const DISTRIBUTION_TABLE_COUNTS = {
  assignment_settings: BY_BUSINESS('assignment_settings'),
  assignment_rule: BY_BUSINESS('assignment_rule'),
} as const;

/** The customers projection (P4.S7, D4700): one row per buyer phone of a business, filled by its orders. */
export const CUSTOMERS_TABLE_COUNTS = {
  cod_customer: BY_BUSINESS('cod_customer'),
} as const;

/** The carriers tables (P5.S1, D5105, D5109): connected accounts, dispatch batches, parcels and what is asked about them (P5.S2). Counted from P5 on. */
export const CARRIERS_TABLE_COUNTS = {
  carrier_account: BY_BUSINESS('carrier_account'),
  dispatch_batch: BY_BUSINESS('dispatch_batch'),
  parcel: BY_BUSINESS('parcel'),
  parcel_action: BY_BUSINESS('parcel_action'),
  // P5.S6: only a real Maystro dispatch fills it; carriers' own integration tests prove its isolation.
  carrier_product: BY_BUSINESS('carrier_product'),
} as const;

/** The tracking tables (P5.S2): a parcel's history, the event keys already heard and the label PDFs asked for. */
export const TRACKING_TABLE_COUNTS = {
  parcel_event: BY_BUSINESS('parcel_event'),
  parcel_event_key: BY_BUSINESS('parcel_event_key'),
  parcel_label_job: BY_BUSINESS('parcel_label_job'),
} as const;

/** The returns tables (P5.S3): returns, the units they expect and what became of them. */
export const RETURNS_TABLE_COUNTS = {
  return_record: BY_BUSINESS('return_record'),
  return_record_item: BY_BUSINESS('return_record_item'),
  return_record_line: BY_BUSINESS('return_record_line'),
} as const;

export const INVENTORY_TABLE_COUNTS = {
  inventory_item: BY_BUSINESS('inventory_item'),
  goods_out: BY_BUSINESS('goods_out'),
  goods_back: BY_BUSINESS('goods_back'),
  goods_move: BY_BUSINESS('goods_move'),
  inventory_event_key: BY_BUSINESS('inventory_event_key'),
  inventory_movement: BY_BUSINESS('inventory_movement'),
} as const;
export const SIMULATOR_TABLE_COUNTS = { cod_simulation: BY_BUSINESS('cod_simulation') } as const;

/** The tables the P2 world fills: P1's, the catalog's, the offers', the collections', the packs' and the import's. */
const P2_TABLE_COUNTS = {
  ...TENANT_TABLE_COUNTS,
  ...CATALOG_TABLE_COUNTS,
  ...OFFERS_TABLE_COUNTS,
  ...COLLECTIONS_TABLE_COUNTS,
  // P2.S2: the packs' and the import's.
  ...CATALOG_PACKS_TABLE_COUNTS,
  ...CATALOG_IMPORT_TABLE_COUNTS,
};

/** The tables only the P3 world fills: delivery pricing's (P3.S1), the storefront's (P3.S2), the intake's (P3.S4). */
const P3_TABLE_COUNTS = { ...DELIVERY_PRICING_TABLE_COUNTS, ...STOREFRONT_TABLE_COUNTS, ...ORDER_INTAKE_TABLE_COUNTS };

/** The P4 tables: order-ops' (P4.S1), distribution's (P4.S4), spam's (P4.S5) and customers' (P4.S7). */
const P4_TABLE_COUNTS = {
  ...ORDER_OPS_TABLE_COUNTS,
  ...DISTRIBUTION_TABLE_COUNTS,
  ...SPAM_TABLE_COUNTS,
  ...CUSTOMERS_TABLE_COUNTS,
};

/** Every counted table: the P2 world's, the P3 world's, the P4 tables and the carriers'. */
const ALL_TABLE_COUNTS = {
  ...P2_TABLE_COUNTS,
  ...P3_TABLE_COUNTS,
  ...P4_TABLE_COUNTS,
  ...CARRIERS_TABLE_COUNTS,
  ...TRACKING_TABLE_COUNTS,
  ...RETURNS_TABLE_COUNTS,
  ...INVENTORY_TABLE_COUNTS,
  ...SIMULATOR_TABLE_COUNTS,
};

export type TenantTable = keyof typeof ALL_TABLE_COUNTS;

/**
 * Catalog tables no server path writes any more: with the collections plugin registered, a product's manual
 * collection links live in `collections_member` (D2309); the table is dropped after P2. The census expects them empty.
 */
export const RETIRED_TABLES: readonly TenantTable[] = ['catalog_product_collection'];

/** The P1 tenant tables: the P1 world fills each. */
export const TENANT_TABLES = Object.keys(TENANT_TABLE_COUNTS) as TenantTable[];

/**
 * The P1 tables, the catalog's, the offers', the collections', the packs' and the import's, less the retired ones: the
 * P2 world fills each.
 */
export const P2_TENANT_TABLES = (Object.keys(P2_TABLE_COUNTS) as TenantTable[]).filter(
  (table) => !RETIRED_TABLES.includes(table),
);

/** The delivery-pricing tables (P3.S1): the delivery-pricing P3 world fills each. */
export const DELIVERY_PRICING_TABLES = Object.keys(DELIVERY_PRICING_TABLE_COUNTS) as TenantTable[];

/** The storefront tables (P3.S2): the storefront P3 world fills each. */
export const STOREFRONT_TABLES = Object.keys(STOREFRONT_TABLE_COUNTS) as TenantTable[];

/** The order intake tables (P3.S4): the order intake P3 world fills each. */
export const ORDER_INTAKE_TABLES = Object.keys(ORDER_INTAKE_TABLE_COUNTS) as TenantTable[];

/** The P3 tables (P3.S1, P3.S2, P3.S4): each P3 world fills its own lane's, none is in P2's. */
export const P3_TENANT_TABLES = Object.keys(P3_TABLE_COUNTS) as TenantTable[];

export const ORDER_OPS_TABLES = Object.keys(ORDER_OPS_TABLE_COUNTS) as TenantTable[];

/** The P4 tables: none is in P2's or P3's. */
export const P4_TENANT_TABLES = Object.keys(P4_TABLE_COUNTS) as TenantTable[];

/** The distribution tables (P4.S4): none is in P2's or P3's. */
export const DISTRIBUTION_TABLES = Object.keys(DISTRIBUTION_TABLE_COUNTS) as TenantTable[];

/** The spam tables (P4.S5): none is in P2's or P3's. */
export const SPAM_TABLES = Object.keys(SPAM_TABLE_COUNTS) as TenantTable[];

export const CUSTOMERS_TABLES = Object.keys(CUSTOMERS_TABLE_COUNTS) as TenantTable[];

export const CARRIERS_TABLES = Object.keys(CARRIERS_TABLE_COUNTS) as TenantTable[];

/** Runs one SQL statement with parameters; the e2e test passes TypeORM's, the evidence runner a `pg` client's. */
export interface SqlRunner {
  query(sql: string, parameters: unknown[]): Promise<{ n: number }[]>;
}

/** A's and B's row counts in every table of `tables` (the P1 tenant tables unless named). */
export async function tenantRowCounts(
  sql: SqlRunner | { rawConnection: SqlRunner },
  [a, b]: readonly [string, string],
  tables: readonly TenantTable[] = TENANT_TABLES,
): Promise<Partial<Record<TenantTable, { a: number; b: number }>>> {
  const runner = 'rawConnection' in sql ? sql.rawConnection : sql;
  const count = async (statement: string, businessId: string): Promise<number> =>
    (await runner.query(statement, [businessId]))[0]?.n ?? 0;
  const entries = await Promise.all(
    tables.map(async (table) => {
      const statement = ALL_TABLE_COUNTS[table];
      return [table, { a: await count(statement, a), b: await count(statement, b) }] as const;
    }),
  );
  return Object.fromEntries(entries);
}

export const TRACKING_TABLES = Object.keys(TRACKING_TABLE_COUNTS) as TenantTable[];

export const RETURNS_TABLES = Object.keys(RETURNS_TABLE_COUNTS) as TenantTable[];

/** The P5 tables: carriers', tracking's and returns'. */
export const P5_TENANT_TABLES: readonly TenantTable[] = [...CARRIERS_TABLES, ...TRACKING_TABLES, ...RETURNS_TABLES];

export const INVENTORY_TABLES = Object.keys(INVENTORY_TABLE_COUNTS) as TenantTable[];
export const SIMULATOR_TABLES = Object.keys(SIMULATOR_TABLE_COUNTS) as TenantTable[];
