# Evidence for P5.S2 (tracking page, parcel drawer and labels)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P5.S2.sh` (with
`P5.S2-api.sh`, `P5.S2-screens.mjs` and `scripts/evidence/lib/p3-s4-*`); only "What was seen" is hand-written.
Data is synthetic. **No carrier was called**: the only adapter is the Private Courier, which has no network, so
validate and refresh answer `tracking.action-not-supported`. Facts no endpoint can produce are planted by SQL: late
marks, older dispatch and stage times, one carrier word, one courier note, one order set back to Confirmed (the order
page notice) and one finished refresh batch (the batch poll).

- Image tagged `cod-platform:evidence-78555da1`, last image-relevant commit `78555da1c15ac22f75c3e2fd0be260b339524131`.
- Page check of `/tracking` (`dashboard-rtl.browser.test.ts -t tracking`): passed

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/actions-batch.md`](api/actions-batch.md) | GET /orders/tracking/actions/:batchId |
| [`api/counts.md`](api/counts.md) | GET /orders/tracking/counts |
| [`api/deliver.md`](api/deliver.md) | POST /orders/deliver/:id |
| [`api/detail.md`](api/detail.md) | GET /orders/tracking/:id |
| [`api/export.md`](api/export.md) | POST /orders/tracking/export |
| [`api/labels.md`](api/labels.md) | POST /orders/labels and GET /orders/labels/:id |
| [`api/label-status.md`](api/label-status.md) | PUT /orders/tracking/label-status |
| [`api/list.md`](api/list.md) | GET /orders/tracking |
| [`api/refresh.md`](api/refresh.md) | POST /orders/tracking/refresh |
| [`api/return.md`](api/return.md) | POST /orders/return/:id |
| [`api/status.md`](api/status.md) | PATCH /orders/tracking/:id |
| [`api/undispatch.md`](api/undispatch.md) | POST /orders/undispatch |
| [`api/validate.md`](api/validate.md) | POST /orders/validate |

## Screenshots

`screens/<name>-{ar,en}-{desktop,mobile}.png` (1280 and 375 wide), and `screens/label-{ar,long}.png`: pages of the PDF
the worker made, rendered by pdftoppm; zbarimg's read-back is in `api/labels.md`.

## Findings printed by the run (not failures)



