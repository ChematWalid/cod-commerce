# Put a failed delivery back (docs/ops/runbook.md)

A processed return of one unit, whose `inventory-returns` delivery fails for good because a database trigger, added and dropped by the script, refuses its row in `goods_back`. The queue's own 8 attempts are waited for as they are.

### Before the return is processed: 5 counted, 1 gone with the parcel

```console
$ psql -At -c 'SELECT (SELECT "stockOnHand" FROM stock_level WHERE "productVariantId" = 74) AS on_shelf, (SELECT count(*) FROM goods_back WHERE "codOrderId" = 263218798339821568) AS return_rows, (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY "recordedAt", id) FROM inventory_movement WHERE "codOrderId" = 263218798339821568) AS history'
4|0|order_dispatched shelf out 1
```

### The cause

```console
$ psql
CREATE TRIGGER evidence_refuse_row BEFORE INSERT ON goods_back: raises an exception
```

### The return is processed: 1 unit arrived, none damaged

```http
POST http://127.0.0.1:23100/orders/returns/process/263218810591383552
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "products": [
    {
      "variantId": "74",
      "totalQuantity": 1,
      "damageQuantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"76-9+uuncn1LZ7oPu14fKRjrWEt194"
date: Mon, 28 Dec 2026 08:17:35 GMT

{
  "id": "263218810591383552",
  "lines": [
    {
      "productId": "46",
      "variantId": "74",
      "restockQty": 1,
      "damagedQty": 0,
      "missingQty": 0
    }
  ]
}
```

### The worker's log

```console
$ docker compose logs worker
worker-1  | error 12/28/26, 8:19 AM - [Inventory] {"event":"inventory.sync_failed","businessId":"<BUSINESS_DEMO>","codOrderId":"263218798339821568","outboxId":"263218812059389952","topic":"return.processed","failure":"QueryFailedError (unexpected)"} 
worker-1  | error 12/28/26, 8:19 AM - [PlatformOutbox] Outbox delivery 263218812059389952:inventory-returns of business <BUSINESS_DEMO> failed (unexpected) 
```

### The delivery ended failed

```console
$ psql -At -c 'SELECT status, attempts, "lastError" FROM outbox_delivery WHERE "outboxId" = 263218812059389952 AND consumer = 'inventory-returns''
failed|8|QueryFailedError (unexpected)
```

### The figures are wrong: the unit that arrived is not on the shelf

```console
$ psql -At -c 'SELECT (SELECT "stockOnHand" FROM stock_level WHERE "productVariantId" = 74) AS on_shelf, (SELECT count(*) FROM goods_back WHERE "codOrderId" = 263218798339821568) AS return_rows, (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY "recordedAt", id) FROM inventory_movement WHERE "codOrderId" = 263218798339821568) AS history'
4|0|order_dispatched shelf out 1
```

### Another business's id: refused (exit 1)

```console
$ docker compose run --rm --no-deps --entrypoint node migrate apps/server/dist/main-outbox-retry.js 263218812059389952 inventory-returns <BUSINESS_SECOND>
 Container cod-evidence-migrate-run-b6ca56cb1f65 Creating 
 Container cod-evidence-migrate-run-b6ca56cb1f65 Created 
info 12/28/26, 8:19 AM - [Vendure Worker] Bootstrapping Vendure Worker (pid: 1)... 
info 12/28/26, 8:19 AM - [Vendure Worker] The plugin "MigrateNoSchedulerPlugin" does not specify a compatibility range, so it is not guaranteed to be compatible with this version of Vendure. 
warn 12/28/26, 8:19 AM - [Vendure Worker] No scheduler strategy is configured! Scheduled tasks will not be executed. 
warn 12/28/26, 8:19 AM - [Vendure Worker] Please use the `DefaultSchedulerPlugin` (or alternative) to enable scheduled tasks. 
info 12/28/26, 8:19 AM - [Vendure Worker] Vendure Worker is ready 
info 12/28/26, 8:19 AM - [Vendure Worker] Vendure Platform: start your free 30-day trial. No card needed. Run: vendure console link (https://vendure.io/pricing?utm_source=vendure-worker) 
info 12/28/26, 8:19 AM - [PlatformHealthPlugin] Draining (shutdown): /readyz now answers 503 
error 12/28/26, 8:19 AM - [outbox-retry] This business has no failed delivery of event 263218812059389952 to "inventory-returns" from the last 6 days 
```

### The cause is removed

```console
$ psql
DROP TRIGGER evidence_refuse_row ON goods_back
```

### The runbook's command (exit 0)

```console
$ docker compose run --rm --no-deps --entrypoint node migrate apps/server/dist/main-outbox-retry.js 263218812059389952 inventory-returns <BUSINESS_DEMO>
 Container cod-evidence-migrate-run-692907db95dd Creating 
 Container cod-evidence-migrate-run-692907db95dd Created 
info 12/28/26, 8:19 AM - [Vendure Worker] Bootstrapping Vendure Worker (pid: 1)... 
info 12/28/26, 8:19 AM - [Vendure Worker] The plugin "MigrateNoSchedulerPlugin" does not specify a compatibility range, so it is not guaranteed to be compatible with this version of Vendure. 
warn 12/28/26, 8:19 AM - [Vendure Worker] No scheduler strategy is configured! Scheduled tasks will not be executed. 
warn 12/28/26, 8:19 AM - [Vendure Worker] Please use the `DefaultSchedulerPlugin` (or alternative) to enable scheduled tasks. 
info 12/28/26, 8:19 AM - [Vendure Worker] Vendure Worker is ready 
info 12/28/26, 8:19 AM - [Vendure Worker] Vendure Platform: start your free 30-day trial. No card needed. Run: vendure console link (https://vendure.io/pricing?utm_source=vendure-worker) 
{"event":"outbox.retry.reopened","outboxId":"263218812059389952","consumer":"inventory-returns","businessId":"<BUSINESS_DEMO>"}
info 12/28/26, 8:19 AM - [PlatformHealthPlugin] Draining (shutdown): /readyz now answers 503 
```

### The job-reconciler queued it, and it ended done

```console
$ psql -At -c 'SELECT status, attempts, "lastError" FROM outbox_delivery WHERE "outboxId" = 263218812059389952 AND consumer = 'inventory-returns''
done|1|
```

### The figures are right: the unit is back on the shelf and in the history

```console
$ psql -At -c 'SELECT (SELECT "stockOnHand" FROM stock_level WHERE "productVariantId" = 74) AS on_shelf, (SELECT count(*) FROM goods_back WHERE "codOrderId" = 263218798339821568) AS return_rows, (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY "recordedAt", id) FROM inventory_movement WHERE "codOrderId" = 263218798339821568) AS history'
5|1|order_dispatched shelf out 1, return_restocked shelf in 1
```

### The same command again: refused (exit 1)

```console
$ docker compose run --rm --no-deps --entrypoint node migrate apps/server/dist/main-outbox-retry.js 263218812059389952 inventory-returns <BUSINESS_DEMO>
 Container cod-evidence-migrate-run-c195c6b30bc2 Creating 
 Container cod-evidence-migrate-run-c195c6b30bc2 Created 
info 12/28/26, 8:25 AM - [Vendure Worker] Bootstrapping Vendure Worker (pid: 1)... 
info 12/28/26, 8:25 AM - [Vendure Worker] The plugin "MigrateNoSchedulerPlugin" does not specify a compatibility range, so it is not guaranteed to be compatible with this version of Vendure. 
warn 12/28/26, 8:25 AM - [Vendure Worker] No scheduler strategy is configured! Scheduled tasks will not be executed. 
warn 12/28/26, 8:25 AM - [Vendure Worker] Please use the `DefaultSchedulerPlugin` (or alternative) to enable scheduled tasks. 
info 12/28/26, 8:25 AM - [Vendure Worker] Vendure Worker is ready 
info 12/28/26, 8:25 AM - [Vendure Worker] Vendure Platform: start your free 30-day trial. No card needed. Run: vendure console link (https://vendure.io/pricing?utm_source=vendure-worker) 
info 12/28/26, 8:25 AM - [PlatformHealthPlugin] Draining (shutdown): /readyz now answers 503 
error 12/28/26, 8:25 AM - [outbox-retry] This business has no failed delivery of event 263218812059389952 to "inventory-returns" from the last 6 days 
```

