# Put a failed delivery back (docs/ops/runbook.md)

A dispatched order of one unit, whose `inventory-orders` deliveries fail for good because a database trigger, added and dropped by the script, refuses its row in `goods_out`. The queue's own 8 attempts are waited for as they are.

### Before the order is dispatched: 5 counted

```console
$ psql -At -c 'SELECT (SELECT "stockOnHand" FROM stock_level WHERE "productVariantId" = 74) AS on_shelf, (SELECT count(*) FROM goods_back WHERE "codOrderId" = 263327386177638400) AS return_rows, (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY "recordedAt", id) FROM inventory_movement WHERE "codOrderId" = 263327386177638400) AS history'
5|0|
```

### The cause

```console
$ psql
CREATE TRIGGER evidence_refuse_row BEFORE INSERT ON goods_out: raises an exception
```

### The worker's log

```console
$ docker compose logs worker
worker-1  | error 12/28/26, 3:31 PM - [Inventory] {"event":"inventory.sync_failed","businessId":"<BUSINESS_DEMO>","codOrderId":"263327386177638400","outboxId":"263327389398859776","topic":"order.dispatched","failure":"QueryFailedError (unexpected)"} 
worker-1  | error 12/28/26, 3:31 PM - [PlatformOutbox] Outbox delivery 263327389398859776:inventory-orders of business <BUSINESS_DEMO> failed (unexpected) 
```

### The delivery ended failed

```console
$ psql -At -c 'SELECT status, attempts, "lastError" FROM outbox_delivery WHERE "outboxId" = 263327389398859776 AND consumer = 'inventory-orders''
failed|8|QueryFailedError (unexpected)
```

### The figures are behind: the unit left the shelf, and the history does not say so

```console
$ psql -At -c 'SELECT (SELECT "stockOnHand" FROM stock_level WHERE "productVariantId" = 74) AS on_shelf, (SELECT count(*) FROM goods_back WHERE "codOrderId" = 263327386177638400) AS return_rows, (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY "recordedAt", id) FROM inventory_movement WHERE "codOrderId" = 263327386177638400) AS history'
4|0|
```

### Another business's id: refused (exit 1)

```console
$ docker compose run --rm --no-deps --entrypoint node migrate apps/server/dist/main-outbox-retry.js 263327389398859776 inventory-orders <BUSINESS_SECOND>
 Container cod-evidence-migrate-run-8765743fd690 Creating 
 Container cod-evidence-migrate-run-8765743fd690 Created 
info 12/28/26, 3:31 PM - [Vendure Worker] Bootstrapping Vendure Worker (pid: 1)... 
info 12/28/26, 3:31 PM - [Vendure Worker] The plugin "MigrateNoSchedulerPlugin" does not specify a compatibility range, so it is not guaranteed to be compatible with this version of Vendure. 
warn 12/28/26, 3:31 PM - [Vendure Worker] No scheduler strategy is configured! Scheduled tasks will not be executed. 
warn 12/28/26, 3:31 PM - [Vendure Worker] Please use the `DefaultSchedulerPlugin` (or alternative) to enable scheduled tasks. 
info 12/28/26, 3:31 PM - [Vendure Worker] Vendure Worker is ready 
info 12/28/26, 3:31 PM - [Vendure Worker] Vendure Platform: start your free 30-day trial. No card needed. Run: vendure console link (https://vendure.io/pricing?utm_source=vendure-worker) 
info 12/28/26, 3:31 PM - [PlatformHealthPlugin] Draining (shutdown): /readyz now answers 503 
error 12/28/26, 3:31 PM - [outbox-retry] This business has no failed delivery of event 263327389398859776 to "inventory-orders" from the last 6 days 
```

### The cause is removed

```console
$ psql
DROP TRIGGER evidence_refuse_row ON goods_out
```

### The runbook's command (exit 0)

```console
$ docker compose run --rm --no-deps --entrypoint node migrate apps/server/dist/main-outbox-retry.js 263327389398859776 inventory-orders <BUSINESS_DEMO>
 Container cod-evidence-migrate-run-4b84682b2ddb Creating 
 Container cod-evidence-migrate-run-4b84682b2ddb Created 
info 12/28/26, 3:31 PM - [Vendure Worker] Bootstrapping Vendure Worker (pid: 1)... 
info 12/28/26, 3:31 PM - [Vendure Worker] The plugin "MigrateNoSchedulerPlugin" does not specify a compatibility range, so it is not guaranteed to be compatible with this version of Vendure. 
warn 12/28/26, 3:31 PM - [Vendure Worker] No scheduler strategy is configured! Scheduled tasks will not be executed. 
warn 12/28/26, 3:31 PM - [Vendure Worker] Please use the `DefaultSchedulerPlugin` (or alternative) to enable scheduled tasks. 
info 12/28/26, 3:31 PM - [Vendure Worker] Vendure Worker is ready 
info 12/28/26, 3:31 PM - [Vendure Worker] Vendure Platform: start your free 30-day trial. No card needed. Run: vendure console link (https://vendure.io/pricing?utm_source=vendure-worker) 
{"event":"outbox.retry.reopened","outboxId":"263327389398859776","consumer":"inventory-orders","businessId":"<BUSINESS_DEMO>"}
info 12/28/26, 3:31 PM - [PlatformHealthPlugin] Draining (shutdown): /readyz now answers 503 
```

### The job-reconciler queued it, and it ended done

```console
$ psql -At -c 'SELECT status, attempts, "lastError" FROM outbox_delivery WHERE "outboxId" = 263327389398859776 AND consumer = 'inventory-orders''
done|1|
```

### The figures are right: the history has the unit that left, once

```console
$ psql -At -c 'SELECT (SELECT "stockOnHand" FROM stock_level WHERE "productVariantId" = 74) AS on_shelf, (SELECT count(*) FROM goods_back WHERE "codOrderId" = 263327386177638400) AS return_rows, (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY "recordedAt", id) FROM inventory_movement WHERE "codOrderId" = 263327386177638400) AS history'
4|0|order_dispatched shelf out 1
```

### The same command again: refused (exit 1)

```console
$ docker compose run --rm --no-deps --entrypoint node migrate apps/server/dist/main-outbox-retry.js 263327389398859776 inventory-orders <BUSINESS_DEMO>
 Container cod-evidence-migrate-run-05305652c37a Creating 
 Container cod-evidence-migrate-run-05305652c37a Created 
info 12/28/26, 3:35 PM - [Vendure Worker] Bootstrapping Vendure Worker (pid: 1)... 
info 12/28/26, 3:35 PM - [Vendure Worker] The plugin "MigrateNoSchedulerPlugin" does not specify a compatibility range, so it is not guaranteed to be compatible with this version of Vendure. 
warn 12/28/26, 3:35 PM - [Vendure Worker] No scheduler strategy is configured! Scheduled tasks will not be executed. 
warn 12/28/26, 3:35 PM - [Vendure Worker] Please use the `DefaultSchedulerPlugin` (or alternative) to enable scheduled tasks. 
info 12/28/26, 3:35 PM - [Vendure Worker] Vendure Worker is ready 
info 12/28/26, 3:35 PM - [Vendure Worker] Vendure Platform: start your free 30-day trial. No card needed. Run: vendure console link (https://vendure.io/pricing?utm_source=vendure-worker) 
info 12/28/26, 3:35 PM - [PlatformHealthPlugin] Draining (shutdown): /readyz now answers 503 
error 12/28/26, 3:35 PM - [outbox-retry] This business has no failed delivery of event 263327389398859776 to "inventory-orders" from the last 6 days 
```

### A return of the unit is processed: 1 arrived, none damaged

```http
POST http://127.0.0.1:23100/orders/returns/process/263328934966333440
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
etag: W/"76-QpgX2n+RGU/d39xNW8VPtFgjrsk"
date: Mon, 28 Dec 2026 15:35:10 GMT

{
  "id": "263328934966333440",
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

### Its unit is on the shelf at once: a return moves its stock itself, with no delivery

```console
$ psql -At -c 'SELECT (SELECT "stockOnHand" FROM stock_level WHERE "productVariantId" = 74) AS on_shelf, (SELECT count(*) FROM goods_back WHERE "codOrderId" = 263327386177638400) AS return_rows, (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY "recordedAt", id) FROM inventory_movement WHERE "codOrderId" = 263327386177638400) AS history'
5|1|order_dispatched shelf out 1, return_restocked shelf in 1
```

