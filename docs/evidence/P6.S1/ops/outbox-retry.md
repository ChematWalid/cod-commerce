# Put a failed delivery back (docs/ops/runbook.md)

A dispatched order of one unit, whose `inventory-orders` deliveries fail for good because a database trigger, added and dropped by the script, refuses its row in `goods_out`. The queue's own 8 attempts are waited for as they are.

### Before the order is dispatched: 5 counted

```console
$ psql -At -c 'SELECT (SELECT "stockOnHand" FROM stock_level WHERE "productVariantId" = 79) AS on_shelf, (SELECT count(*) FROM goods_back WHERE "codOrderId" = 264736073635074048) AS return_rows, (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY "recordedAt", id) FROM inventory_movement WHERE "codOrderId" = 264736073635074048) AS history'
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
worker-1  | error 1/1/27, 12:48 PM - [Inventory] {"event":"inventory.sync_failed","businessId":"<BUSINESS_DEMO>","codOrderId":"264736073635074048","outboxId":"264736076126486528","topic":"order.dispatched","failure":"QueryFailedError (unexpected)"} 
worker-1  | error 1/1/27, 12:48 PM - [PlatformOutbox] Outbox delivery 264736076126486528:inventory-orders of business <BUSINESS_DEMO> failed (unexpected) 
```

### The delivery ended failed

```console
$ psql -At -c 'SELECT status, attempts, "lastError" FROM outbox_delivery WHERE "outboxId" = 264736076126486528 AND consumer = 'inventory-orders''
failed|8|QueryFailedError (unexpected)
```

### The figures are behind: the unit left the shelf, and the history does not say so

```console
$ psql -At -c 'SELECT (SELECT "stockOnHand" FROM stock_level WHERE "productVariantId" = 79) AS on_shelf, (SELECT count(*) FROM goods_back WHERE "codOrderId" = 264736073635074048) AS return_rows, (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY "recordedAt", id) FROM inventory_movement WHERE "codOrderId" = 264736073635074048) AS history'
4|0|
```

### Another business's id: refused (exit 1)

```console
$ docker compose run --rm --no-deps --entrypoint node migrate apps/server/dist/main-outbox-retry.js 264736076126486528 inventory-orders <BUSINESS_SECOND>
 Container cod-evidence-migrate-run-51c0e610852c Creating 
 Container cod-evidence-migrate-run-51c0e610852c Created 
info 1/1/27, 12:48 PM - [Vendure Worker] Bootstrapping Vendure Worker (pid: 1)... 
info 1/1/27, 12:48 PM - [Vendure Worker] The plugin "MigrateNoSchedulerPlugin" does not specify a compatibility range, so it is not guaranteed to be compatible with this version of Vendure. 
warn 1/1/27, 12:48 PM - [Vendure Worker] No scheduler strategy is configured! Scheduled tasks will not be executed. 
warn 1/1/27, 12:48 PM - [Vendure Worker] Please use the `DefaultSchedulerPlugin` (or alternative) to enable scheduled tasks. 
info 1/1/27, 12:48 PM - [Vendure Worker] Vendure Worker is ready 
info 1/1/27, 12:48 PM - [Vendure Worker] Vendure Platform: start your free 30-day trial. No card needed. Run: vendure console link (https://vendure.io/pricing?utm_source=vendure-worker) 
info 1/1/27, 12:48 PM - [PlatformHealthPlugin] Draining (shutdown): /readyz now answers 503 
error 1/1/27, 12:48 PM - [outbox-retry] This business has no failed delivery of event 264736076126486528 to "inventory-orders" from the last 6 days 
```

### The cause is removed

```console
$ psql
DROP TRIGGER evidence_refuse_row ON goods_out
```

### The runbook's command (exit 0)

```console
$ docker compose run --rm --no-deps --entrypoint node migrate apps/server/dist/main-outbox-retry.js 264736076126486528 inventory-orders <BUSINESS_DEMO>
 Container cod-evidence-migrate-run-d7ae965a06c6 Creating 
 Container cod-evidence-migrate-run-d7ae965a06c6 Created 
info 1/1/27, 12:48 PM - [Vendure Worker] Bootstrapping Vendure Worker (pid: 1)... 
info 1/1/27, 12:48 PM - [Vendure Worker] The plugin "MigrateNoSchedulerPlugin" does not specify a compatibility range, so it is not guaranteed to be compatible with this version of Vendure. 
warn 1/1/27, 12:48 PM - [Vendure Worker] No scheduler strategy is configured! Scheduled tasks will not be executed. 
warn 1/1/27, 12:48 PM - [Vendure Worker] Please use the `DefaultSchedulerPlugin` (or alternative) to enable scheduled tasks. 
info 1/1/27, 12:48 PM - [Vendure Worker] Vendure Worker is ready 
info 1/1/27, 12:48 PM - [Vendure Worker] Vendure Platform: start your free 30-day trial. No card needed. Run: vendure console link (https://vendure.io/pricing?utm_source=vendure-worker) 
{"event":"outbox.retry.reopened","outboxId":"264736076126486528","consumer":"inventory-orders","businessId":"<BUSINESS_DEMO>"}
info 1/1/27, 12:48 PM - [PlatformHealthPlugin] Draining (shutdown): /readyz now answers 503 
```

### The job-reconciler queued it, and it ended done

```console
$ psql -At -c 'SELECT status, attempts, "lastError" FROM outbox_delivery WHERE "outboxId" = 264736076126486528 AND consumer = 'inventory-orders''
done|1|
```

### The figures are right: the history has the unit that left, once

```console
$ psql -At -c 'SELECT (SELECT "stockOnHand" FROM stock_level WHERE "productVariantId" = 79) AS on_shelf, (SELECT count(*) FROM goods_back WHERE "codOrderId" = 264736073635074048) AS return_rows, (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY "recordedAt", id) FROM inventory_movement WHERE "codOrderId" = 264736073635074048) AS history'
4|0|order_dispatched shelf out 1
```

### The same command again: refused (exit 1)

```console
$ docker compose run --rm --no-deps --entrypoint node migrate apps/server/dist/main-outbox-retry.js 264736076126486528 inventory-orders <BUSINESS_DEMO>
 Container cod-evidence-migrate-run-bd700effd7ed Creating 
 Container cod-evidence-migrate-run-bd700effd7ed Created 
info 1/1/27, 12:50 PM - [Vendure Worker] Bootstrapping Vendure Worker (pid: 1)... 
info 1/1/27, 12:50 PM - [Vendure Worker] The plugin "MigrateNoSchedulerPlugin" does not specify a compatibility range, so it is not guaranteed to be compatible with this version of Vendure. 
warn 1/1/27, 12:50 PM - [Vendure Worker] No scheduler strategy is configured! Scheduled tasks will not be executed. 
warn 1/1/27, 12:50 PM - [Vendure Worker] Please use the `DefaultSchedulerPlugin` (or alternative) to enable scheduled tasks. 
info 1/1/27, 12:50 PM - [Vendure Worker] Vendure Worker is ready 
info 1/1/27, 12:50 PM - [Vendure Worker] Vendure Platform: start your free 30-day trial. No card needed. Run: vendure console link (https://vendure.io/pricing?utm_source=vendure-worker) 
info 1/1/27, 12:50 PM - [PlatformHealthPlugin] Draining (shutdown): /readyz now answers 503 
error 1/1/27, 12:50 PM - [outbox-retry] This business has no failed delivery of event 264736076126486528 to "inventory-orders" from the last 6 days 
```

### A return of the unit is processed: 1 arrived, none damaged

```http
POST http://127.0.0.1:23100/orders/returns/process/264736940719345664
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "products": [
    {
      "variantId": "79",
      "totalQuantity": 1,
      "damageQuantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"76-D4/eZenh4ZsZEg5QTnfzg754oGQ"
date: Fri, 01 Jan 2027 12:50:05 GMT

{
  "id": "264736940719345664",
  "lines": [
    {
      "productId": "51",
      "variantId": "79",
      "restockQty": 1,
      "damagedQty": 0,
      "missingQty": 0
    }
  ]
}
```

### Its unit is on the shelf at once: a return moves its stock itself, with no delivery

```console
$ psql -At -c 'SELECT (SELECT "stockOnHand" FROM stock_level WHERE "productVariantId" = 79) AS on_shelf, (SELECT count(*) FROM goods_back WHERE "codOrderId" = 264736073635074048) AS return_rows, (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY "recordedAt", id) FROM inventory_movement WHERE "codOrderId" = 264736073635074048) AS history'
5|1|order_dispatched shelf out 1, return_restocked shelf in 1
```

