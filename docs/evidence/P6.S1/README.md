# Evidence for P6.S1 (inventory: counting, adding, adjusting, editing, stop counting)

Transcripts from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P6.S1.sh` (with `P6.S1-api.sh` and
`scripts/evidence/lib/*`). Data is synthetic. One stock total is set by SQL to reach the largest countable figure.

- Image tagged `cod-platform:evidence-370d94cb`, last image-relevant commit `370d94cb5ad77a25f9dfc9c6f542d9aab419ebe8`.

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/add.md`](api/add.md) | POST /inventory/add/:id |
| [`api/adjust.md`](api/adjust.md) | POST /inventory/adjust/:id |
| [`api/batch.md`](api/batch.md) | POST /inventory/batch |
| [`api/edit.md`](api/edit.md) | PATCH /inventory/:id |
| [`api/stop.md`](api/stop.md) | POST /inventory/untrack/:id |
