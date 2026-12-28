# Evidence for P6.S1 (inventory: counting, adding, adjusting, editing, stop counting, sold out follows stock)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P6.S1.sh` (with `P6.S1-api.sh` and
`P6.S1-outbox.sh`, `P6.S1-sold-out.sh`, `P6.S1-sold-out-screens.mjs` and `scripts/evidence/lib/*`). Data is synthetic. One stock total is set by SQL to reach the largest countable figure.

## Operations

[`ops/outbox-retry.md`](ops/outbox-retry.md): a failed stock event put back with the runbook's command.

- Image tagged `cod-platform:evidence-fc98453b`, last image-relevant commit `fc98453bddffd4b0daccc2c482e6ad22afcb0499`.

## Screens

Sold out follows stock, in [`screens/`](screens/): the dashboard (ar, en) and the storefront (ar, fr, en), desktop and 390 px.

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/add.md`](api/add.md) | POST /inventory/add/:id |
| [`api/adjust.md`](api/adjust.md) | POST /inventory/adjust/:id |
| [`api/batch.md`](api/batch.md) | POST /inventory/batch |
| [`api/edit.md`](api/edit.md) | PATCH /inventory/:id |
| [`api/sold-out.md`](api/sold-out.md) | GET /catalog/products/:id, sold out follows stock |
| [`api/stop-orders.md`](api/stop-orders.md) | POST /catalog/sold-out-products/stop-orders and /resume-orders |
| [`api/stop.md`](api/stop.md) | POST /inventory/untrack/:id |
| [`api/stopped-order.md`](api/stopped-order.md) | POST /api/store/orders for a product whose orders are stopped |
| [`api/switch-refused.md`](api/switch-refused.md) | PATCH /catalog/products/:id, the sold-out switch of a counted product |
