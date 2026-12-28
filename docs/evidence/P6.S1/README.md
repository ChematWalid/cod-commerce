# Evidence for P6.S1 (inventory: counting, adding, adjusting, editing, stop counting)

Transcripts from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P6.S1.sh` (with `P6.S1-api.sh` and
`scripts/evidence/lib/*`). Data is synthetic. One stock total is set by SQL to reach the largest countable figure.

## Operations

[`ops/outbox-retry.md`](ops/outbox-retry.md): a failed stock event put back with the runbook's command.

- Image tagged `cod-platform:evidence-2888686e`, last image-relevant commit `2888686eaf924b3196abae9e7d8d1218712e5195`.

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/add.md`](api/add.md) | POST /inventory/add/:id |
| [`api/adjust.md`](api/adjust.md) | POST /inventory/adjust/:id |
| [`api/batch.md`](api/batch.md) | POST /inventory/batch |
| [`api/edit.md`](api/edit.md) | PATCH /inventory/:id |
| [`api/stop.md`](api/stop.md) | POST /inventory/untrack/:id |
