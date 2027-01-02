# Evidence for P6.S2 (stock locations, transfers and packaging)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P6.S2.sh` (with `P6.S2-api.sh`, `P6.S2-screens.mjs`, their `P6.S2-packaging-*` twins and `scripts/evidence/lib/*`). Data is synthetic. No carrier was called: the parcels go with a courier of the business. What the screenshots show is in [`scripts/evidence/P6.S2-seen.md`](../../../scripts/evidence/P6.S2-seen.md).

- Image tagged `cod-platform:evidence-b6e6a0ae`, last image-relevant commit `b6e6a0ae757fa4d1dba87e51607004e878f99f0d`.

## Screens

`screens/{places,packaging}-<screen>-{ar,en}-{desktop,mobile}.png`, desktop and 390 px.

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/add-adjust-location.md`](api/add-adjust-location.md) | POST /inventory/batch and /inventory/adjust/:id, with a location |
| [`api/consolidate.md`](api/consolidate.md) | POST /inventory/locations/consolidate |
| [`api/dispatch.md`](api/dispatch.md) | POST /orders/dispatch, with a location |
| [`api/export.md`](api/export.md) | GET /inventory/export |
| [`api/history.md`](api/history.md) | GET /inventory/history?locationId= |
| [`api/import-preview.md`](api/import-preview.md) | POST /inventory/imports/:id/preview |
| [`api/import-upload.md`](api/import-upload.md) | POST /inventory/imports |
| [`api/location-close.md`](api/location-close.md) | POST /inventory/locations/:id/close |
| [`api/location-create.md`](api/location-create.md) | POST /inventory/locations |
| [`api/location-default.md`](api/location-default.md) | POST /inventory/locations/:id/default |
| [`api/location-reopen.md`](api/location-reopen.md) | POST /inventory/locations/:id/reopen |
| [`api/location-update.md`](api/location-update.md) | PATCH /inventory/locations/:id |
| [`api/locations-list.md`](api/locations-list.md) | GET /inventory/locations |
| [`api/packaging-adjust.md`](api/packaging-adjust.md) | POST /inventory/packages/adjust/:id |
| [`api/packaging-create.md`](api/packaging-create.md) | POST /inventory/packages |
| [`api/packaging-history.md`](api/packaging-history.md) | GET /inventory/history, with packaging |
| [`api/packaging-list.md`](api/packaging-list.md) | GET /inventory/packages |
| [`api/packaging-update.md`](api/packaging-update.md) | PATCH /inventory/packages/:id |
| [`api/return-process.md`](api/return-process.md) | POST /orders/returns/process/:id |
| [`api/stock-list.md`](api/stock-list.md) | GET /inventory |
| [`api/transfer.md`](api/transfer.md) | POST /inventory/transfers |
