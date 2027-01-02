// @ts-check

/**
 * The files that may reach TypeORM directly (ADR 0002, A7, A10). Any other file goes through `TenantRepository`.
 * `platform-store-lookup` is the unscoped read path and `tenant-transaction` runs only `set_config`. `order-number.service` updates the sequence row, which is keyed by the business itself.
 * Every entry names one file (or the seed folder) and says why; there is no blanket exemption.
 */
export const RAW_DATA_ACCESS_FILES = [
  '**/plugins/tenancy/infrastructure/tenant-repository.ts',
  '**/plugins/tenancy/infrastructure/platform-store-lookup.ts',
  '**/plugins/tenancy/infrastructure/tenant-transaction.ts',
  '**/plugins/tenancy/infrastructure/order-number.service.ts',
  '**/plugins/tenancy/infrastructure/vendure-channel-provisioner.ts',
  // Reads Vendure's account-level `user` row to build the superadmin context (A2).
  '**/plugins/tenancy/infrastructure/superadmin-context.factory.ts',
  // `account_token` is an account-level table, not a tenant one (D24).
  '**/plugins/auth/infrastructure/typeorm-account-token.repository.ts',
  '**/plugins/auth/infrastructure/account-token-purge.task.ts',
  // `session` is Vendure's account-level table, and SessionService has no single-session delete (D22).
  '**/plugins/auth/infrastructure/session-terminator.ts',
  // `administrator` is Vendure's account-level table, and the claim lock runs only an advisory lock (D41).
  '**/plugins/auth/infrastructure/vendure-account-identity.ts',
  '**/plugins/auth/infrastructure/email-claim-lock.ts',
  // The profile reads and writes the same account-level `administrator` row.
  '**/plugins/auth/infrastructure/vendure-account-profile.ts',
  // `authentication_method` and `user` are Vendure's account-level tables (D36).
  '**/plugins/auth/infrastructure/vendure-external-identity.ts',
  // `administrator` is Vendure's account-level table; every read carries the caller's business.
  '**/plugins/rbac/infrastructure/vendure-actor-directory.ts',
  // The same account-level `administrator` and `role` rows: an export worker re-checks its actor's roles (D4203).
  '**/plugins/order-ops/infrastructure/export-actor-access.ts',
  // Runs only the advisory lock (D70).
  '**/plugins/rbac/infrastructure/rbac-lock.ts',
  // `session` and `administrator` are Vendure's account-level tables (D55).
  '**/plugins/rbac/infrastructure/role-session-flusher.ts',
  // The public invitation routes know a token, not a business: this one read finds the invitation's business by its
  // token hash and returns only that and the id; everything after runs in that business (D208). RLS keeps it (P10.S2).
  '**/plugins/team/infrastructure/invitation-token-lookup.ts',
  // Runs only the advisory lock (D213).
  '**/plugins/team/infrastructure/pg-business-lock.adapter.ts',
  // Runs only the advisory lock that serialises saves of one product (P2.S1 Task 11 review).
  '**/plugins/catalog/infrastructure/pg-product-lock.ts',
  // Runs only the advisory locks that keep product saves and taxonomy deletes apart (P2.S1 Task 12 review).
  '**/plugins/catalog/infrastructure/pg-taxonomy-lock.ts',
  // Runs only the advisory locks that keep product saves and media deletes apart (P2.S1 Task 13 review, D2128).
  '**/plugins/catalog/infrastructure/pg-media-lock.ts',
  // Asset reads AssetService has only per channel: assets by id, their channels, and whether a live product, variant
  // or collection uses one (core reads only featured images). Every id was found in the business's `catalog_media`
  // first (P2.S1 Task 13, D2128, D2132).
  '**/plugins/catalog/infrastructure/vendure-asset-reads.ts',
  // The batched, read-only product facts of collection rules: Vendure's product, variant, price and option tables, which
  // hold no tenant column, joined to the caller's channel after the reader checked it is the store's; only the names
  // are read over the channels of every store of the scope's business, deleted products too, so that past profit keeps
  // its names (P6.S4). Product ids are parsed first. Vendure's services read one product at a time (N+1) and have no
  // keyset page or option list (P2.S3, D2308).
  '**/plugins/catalog/infrastructure/vendure-product-facts.query.ts',
  // One read of Vendure's product, variant, stock level and global settings rows with the scope's own settings row, always
  // joined to the caller's channel: whether products are sold out, and the ids of their empty variants (D6106).
  '**/plugins/catalog/infrastructure/vendure-sale-states.query.ts',
  // Runs only the transaction advisory lock that serialises the membership writers of one store (P2.S3, D2334).
  '**/plugins/collections-rules/infrastructure/pg-collections-lock.ts',
  // Runs only the transaction advisory locks that order the storefront projection's writers (post-P3 audit, #362).
  '**/plugins/storefront-api/infrastructure/pg-projection-lock.ts',
  // `platform_task_heartbeat` is a platform table, one row per scheduled task (D108, D120).
  '**/plugins/platform-jobs/infrastructure/task-heartbeat.repository.ts',
  // DDL and catalog reads of partition maintenance (`SET LOCAL`, `pg_advisory_xact_lock`); no tenant row (D106).
  '**/plugins/platform-partitions/infrastructure/postgres-partition-catalog.ts',
  // `keepIf` reads per partition whether an outbox row is still open: a cross-tenant check that names no business and returns no row (D107).
  '**/plugins/platform-outbox/infrastructure/outbox-partition-policies.ts',
  // Platform scan of due outbox rows for the sweeper, the reconciler and the jobs health: ids, `businessId`, statuses and times only (D125).
  '**/plugins/platform-outbox/infrastructure/outbox-due-scan.ts',
  // The dedupe-key insert `ON CONFLICT DO NOTHING` on the platform table `inbound_webhook_key`, in the caller's transaction; the stored webhooks go through TenantRepository (D108, D109).
  '**/plugins/platform-webhooks/infrastructure/webhook-store.ts',
  // Platform scan of received webhooks for the reconciler (ids, `businessId`, attempts and times only) and the delete of expired keys of `inbound_webhook_key` (D105, D107).
  '**/plugins/platform-webhooks/infrastructure/inbound-due-scan.ts',
  // Two raw statements, both bound to the scope's business: the first-use `INSERT … ON CONFLICT ("businessId") DO NOTHING` of a data key, and the one-statement secret upsert `ON CONFLICT ("businessId", "provider", "ref") DO UPDATE`, so a race raises no unique violation that TypeORM would log with the sealed value; reads and deletes go through TenantRepository (D114, D130).
  '**/plugins/platform-secrets/infrastructure/typeorm-secret.repositories.ts',
  // Selects the `businessId` of data keys wrapped by a KEK other than the active one, across businesses, to queue their rewrap (D114); the rewrap itself goes through TenantRepository.
  '**/plugins/platform-secrets/infrastructure/retired-kek-scan.ts',
  // `feature_flag` and `feature_flag_override` are platform tables: staff-managed configuration with no owner (D108, D116).
  '**/plugins/platform-flags/infrastructure/typeorm-flag-store.ts',
  // `geo_province` and `geo_town` are global reference tables with no tenant: the seed upserts them (D3103, D3116).
  '**/plugins/geo/infrastructure/typeorm-geo-seed.store.ts',
  // Reads every row of the same global geo tables for the public provinces routes, once per process (D3103, D3130).
  '**/plugins/geo/infrastructure/typeorm-geo-reference.reader.ts',
  // Hands the raw connection to the two readiness probes below; it runs no query itself.
  '**/plugins/platform-health/platform-health.plugin.ts',
  // Runs only `SELECT 1`: no table at all.
  '**/plugins/platform-health/infrastructure/postgres.probe.ts',
  // Reads only TypeORM's migrations table, which holds no tenant row.
  '**/plugins/platform-health/infrastructure/migrations.probe.ts',
  // The seeds below write platform rows before any tenant exists; a seed file not listed here is under the gate.
  // Vendure's `country` and `zone` rows for Algeria.
  'apps/server/src/seed/ensure-algeria-zone.ts',
  // Reads the Algeria `zone` and Vendure's default `channel`.
  'apps/server/src/seed/ensure-default-channel.ts',
  // Vendure's `tax_category` and `tax_rate` rows of the zero tax.
  'apps/server/src/seed/ensure-zero-tax.ts',
  // Reads Vendure's account-level `user` row of the superadmin.
  'apps/server/src/seed/seed-platform-defaults.ts',
  // Reads Vendure's account-level `administrator` rows to find the demo owners.
  'apps/server/src/seed/seed-demo-businesses.ts',
  // Reads and writes Vendure's account-level `administrator` rows of the demo members.
  'apps/server/src/seed/seed-demo-members.ts',
  // Takes (and polls for) only the migration advisory lock on its own `pg` client (the one file that imports `pg`); it reads no table.
  'apps/server/src/roles/migrate.role.ts',
  // Reruns migration `CodOrderSearchText1796000000003`'s backfill after its deploy, across businesses, as the migration
  // itself does (P4.S2, D4205); it runs no other statement.
  'apps/server/src/scripts/backfill-order-search-text.ts',
  // Runs only the transaction advisory lock that serialises the rule writers of one store (P4.S6, D4610 f).
  '**/plugins/spam/infrastructure/pg-spam-rules-lock.ts',
  // Runs only the transaction advisory lock that serialises who adds product studies to one business (P6.S5, D6506).
  '**/plugins/simulator/infrastructure/pg-studies-lock.ts',
  // Runs only the transaction advisory lock that serialises the charges of one carrier account (P6.S3, D6315).
  '**/plugins/finance/infrastructure/charges/pg-carrier-lock.ts',
  // Reads bound to the scope's business, in one read-only snapshot, of what the owners of the tables export: amounts
  // grouped by line and day, per product, wilaya or ad, counts of orders and of missing units, and what changed a range after it ended. Sums,
  // counts, days, ids and cost categories only (P6.S4, D6401, D6402, D6403, D6438).
  '**/plugins/profit/infrastructure/profit.repository.ts',
  // Runs only the transaction advisory lock that counts one business's profit reads at once, and the time limit of
  // their statements; it reads no table (P6.S4, D6452).
  '**/plugins/profit/infrastructure/profit-runs.ts',
  // Runs only the transaction advisory lock that serialises one business's picks and rule writes (P4.S4, D4410).
  '**/plugins/distribution/infrastructure/pg-distribution-lock.ts',
  // Raw statements bound to the scope's business: the `assignment_settings` upserts `ON CONFLICT ("businessId") DO
  // UPDATE`, so a business's first concurrent saves never abort a pick's transaction; reads go through TenantRepository
  // (P4.S4 Task 3 review).
  '**/plugins/distribution/infrastructure/assignment-settings.repository.ts',
  // Raw statements bound to the scope's business: the `spam_settings` upsert and the list inserts `ON CONFLICT ... DO
  // UPDATE / DO NOTHING`, so a concurrent first save never aborts a caller's transaction; reads go through
  // TenantRepository (#530).
  '**/plugins/spam/infrastructure/spam-settings.repository.ts',
  '**/plugins/spam/infrastructure/spam-list.repository.ts',
  // Runs only the advisory lock that serialises saves and recomputes of one pack product (P2.S2 Task 4 review, D2241).
  '**/plugins/catalog-packs/infrastructure/pg-pack-lock.ts',
  // Runs only the intake's transaction advisory locks on the quote hash and the buyer phone (P3.S4, D3405).
  '**/plugins/order-intake/infrastructure/tenant-intake-transaction.adapter.ts',
  // The advisory queue of one variant's stock, that variant read under it, and its `stock_level` row at zero when the
  // start of counting finds none (D6102); all in the caller's transaction.
  '**/plugins/order-intake/infrastructure/vendure/stock-row-locks.ts',
  // Vendure's stock ledger rows of order lines the caller already reached: ids and unit sums only.
  '**/plugins/order-intake/infrastructure/vendure/held-units.ts',
  // Vendure's variant and stock level rows of variants found in the caller's store or item table first, and what the
  // unfinished orders of the scope's business hold of one, when its count begins (D6169).
  '**/plugins/inventory/infrastructure/vendure-shelf.ts',
  // One read, for variants being counted or shown on a stock page: their units in a `Pending` fulfilment. The order's row
  // is joined on the scope's business and stores, its parcel, account and origin on that order (D6104, D6145, 6d-1).
  '**/plugins/inventory/infrastructure/open-shipments.query.ts',
  // One read, for the variant being counted: its units in confirmed parcels awaiting pickup, from the scope's business and
  // store; location ids and units only (6d-1).
  '**/plugins/inventory/infrastructure/awaiting-pickup.query.ts',
  // In the sale's own transaction, from Vendure's stock ledger rows just written: one insert whose business and store
  // come from the order's own row, never from the caller, and one read of that order's rows (D6102).
  '**/plugins/inventory/infrastructure/sale.recorder.ts',
  // In the transaction of Vendure's own stock movement: what the variants it moved have left, with the business and store
  // of their one `inventory_item` row, never the caller's (D6106).
  '**/plugins/inventory/infrastructure/sold-out.watcher.ts',
  // Asks the caller's context which transaction it is in, to count a transaction once; it reads no table (D6169).
  '**/plugins/inventory/infrastructure/sold-out.signals.ts',
  // One statement bound to the scope's business, so that every total is of the same moment: `inventory_item`,
  // `goods_move`, `goods_out`, `goods_back`, `return_record` and `cod_order`, with Vendure's stock level, variant and
  // fulfilment rows they reference; counts and prices only (D6112).
  '**/plugins/inventory/infrastructure/inventory-totals.reader.ts',
  // Bound to the scope's business and stores: what was sold or lost on the shelf without a buy price, and, for a variant
  // whose stock is locked, that price on the `goods_move`, `goods_out` and `inventory_movement` rows without one (D6435).
  '**/plugins/inventory/infrastructure/missing-costs.repository.ts',
  // The same for packaging, its row locked: `packaging_use` and `inventory_movement` rows without a buy price (D6446).
  '**/plugins/inventory/infrastructure/packaging/packaging-costs.repository.ts',
  // One read bound to the scope's business, of the orders asked for: the units their lost parcels held, from `goods_move`,
  // `goods_out`, `goods_back`, `return_record` and `parcel`; ids, units and prices only (D6439).
  '**/plugins/inventory/infrastructure/order-costs.reader.ts',
  // One read bound to the scope's business and store: which counted variants of `inventory_item` have units at another
  // location, from `inventory_elsewhere` and Vendure's stock level; ids and SKUs only (D6211).
  '**/plugins/inventory/infrastructure/locations/units-away.query.ts',
  // Platform gauge: one count across businesses of counted variants whose resting location is below 0; no ids.
  '**/plugins/inventory/infrastructure/locations/short-places.query.ts',
  // The nightly hold check, one store per statement across businesses: Vendure's stock levels, order lines and stock
  // ledger of the open orders of its counted variants; ids and unit sums only, and it writes nothing (D6169).
  '**/plugins/inventory/infrastructure/hold-check/hold-figures.reader.ts',
  // One statement bound to the scope's business: its open orders, with Vendure's order lines, variants, stock levels and
  // stock ledger rows they reference; ids, unit sums and yes or no only (D6118).
  '**/plugins/order-intake/infrastructure/order-stock.reader.ts',
  // One raw statement bound to the scope's business and store: the `order_counter` upsert `ON CONFLICT ("businessId",
  // "storeId", "status") DO UPDATE`, so a store's first concurrent orders never abort on a unique violation (D3432).
  '**/plugins/order-intake/infrastructure/pg-order-counter.ts',
  // Two raw statements bound to the scope's business and store: the `abandoned_checkout` send and conversion upserts
  // `ON CONFLICT ("businessId", "storeId", "deviceId", "phoneE164") DO UPDATE ... WHERE status = 'abandoned'`, so sends
  // and the order's conversion never race into a unique violation and a converted row stays converted (D3466, D3471).
  '**/plugins/order-intake/infrastructure/pg-abandoned-checkout.writer.ts',
  // Two raw statements of the beacon flush, each bound to one business of the batch: the `visitor_event` insert
  // `ON CONFLICT ("occurredAt", "streamId") DO NOTHING` and the `visitor_session` upsert `ON CONFLICT ("businessId",
  // "storeId", "deviceId") DO UPDATE`, so the at-least-once flush written twice keeps the same rows (D3478).
  '**/plugins/order-intake/infrastructure/pg-visitor.writer.ts',
  // Reads job rows of both catalog-import job tables across businesses (ids, scope, status, actor, times; never a
  // payload) for the worker and the job reconciler; every write goes through TenantRepository (P2.S2 Task 6, D2212).
  '**/plugins/catalog-import/infrastructure/postgres-job-scan.ts',
  // The nightly consistency check reads `cod_order` joined to Vendure's `order` across businesses: ids, `businessId`
  // and the two state words only, never a name or phone; it writes nothing (P4.S1 Task 12, ADR 0009 Consequences).
  '**/plugins/order-ops/infrastructure/consistency-check.reader.ts',
  // The same nightly check, across businesses: the open orders whose Vendure lines hold other units than their packs'
  // recorded products; it answers ids only and writes nothing (P6.S7, D6728).
  '**/plugins/order-ops/infrastructure/pack-units.reader.ts',
  // One raw statement bound to the scope's business: the `cod_customer` row lock, an upsert `ON CONFLICT ("businessId",
  // "phoneE164") DO UPDATE` that makes the phone's row exist and locks it, so recounts of one buyer take turns (D4700).
  '**/plugins/customers/infrastructure/pg-customer-store.ts',
  // One raw statement bound to the scope's business: the idempotency claim `INSERT … ON CONFLICT ("businessId", "key")
  // DO NOTHING RETURNING`, so a double click waits for the first placement instead of aborting the placer's
  // transaction on a unique violation; reads and the fill go through TenantRepository (P4.S3, D4300).
  '**/plugins/order-ops/infrastructure/dashboard-order-request.repository.ts',
  // Vendure's own `order`, `stock_movement` and `payment` rows of one order an action already reached, on that order's
  // store channel in the caller's transaction: the order-row lock every move and edit takes first, a line's sold
  // units, the COD payment's amount after an edit (P4.S3, D4302), a fulfilment's tracking code (P5.S1), and
  // its state set back to Shipped so that an order marked delivered by hand can follow its parcel (#636).
  '**/plugins/order-ops/infrastructure/vendure/vendure-order-rows.ts',
  // Reads `order_export_job` rows across businesses (ids, scope, status, actor, times; never the stored request) for
  // the imports-exports worker and the job reconciler; every write goes through TenantRepository (P4.S2 Task 8b, M3).
  '**/plugins/order-ops/infrastructure/order-export-job.scan.ts',
  // Three reads of `carrier_account` across businesses, selecting the id and `businessId` only: the account a webhook
  // names by its 128-bit key, the pages of the polling task, and the accounts whose prices are due (P5.S4). Everything
  // after runs in that business's scope (P5.S1, M8).
  '**/plugins/carriers/infrastructure/carrier-account-directory.ts',
  // Reads `parcel` across businesses for the job reconciler (ids, `businessId`, the call count and times; no buyer value,
  // number or reference); every write after it goes through TenantRepository in that business's scope (P5.S1, B2). The
  // gauges also read the order's and the store's status.
  '**/plugins/carriers/infrastructure/dispatch.scan.ts',
  // Reads `parcel_action` rows across businesses for the job reconciler, one row per open job (its id, `businessId`, the
  // kind, the run count and times), and for the purge of finished ones (id, `businessId`); every write after it goes
  // through TenantRepository in that business's scope (P5.S2).
  '**/plugins/carriers/infrastructure/parcel-action.scan.ts',
  // Reads `parcel_label_job` rows across businesses for the job reconciler and the files' expiry (id, `businessId`,
  // status, time; never the orders); every write after it goes through TenantRepository in that business's scope
  // (P5.S2, D5217).
  '**/plugins/tracking/infrastructure/labels/label-job.scan.ts',
  // Reads `expense` across businesses for the daily task that books what falls due, by the partial index `expense_due`:
  // ids and the schedule only; every write after it runs in that business's scope (P6.S4, D6413).
  '**/plugins/finance/infrastructure/costs/due-expense.scan.ts',
  // Vendure's variant-channel row, which holds no tenant column: whether one variant is on the caller's channel (D6103).
  '**/plugins/tenancy/infrastructure/platform-stock-strategy.ts',
];
