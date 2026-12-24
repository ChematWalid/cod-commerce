# Evidence for P5.S2 (tracking page, parcel drawer and labels)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P5.S2.sh` (with
`P5.S2-api.sh`, `P5.S2-screens.mjs` and `scripts/evidence/lib/p3-s4-*`); only "What was seen" is hand-written.
Data is synthetic. **No carrier was called**: the only adapter is the Private Courier, which has no network, so
validate and refresh answer `tracking.action-not-supported`. Facts no endpoint can produce are planted by SQL: late
marks, older dispatch and stage times, one carrier word, one courier note, two orders set back to Confirmed (the
order page notice and closing it) and one finished refresh batch (the batch poll).

- Image tagged `cod-platform:evidence-50eb9620`, last image-relevant commit `50eb962046b46845d29728c61bc57977ff8b4513`.
- Page check of `/tracking` (`dashboard-rtl.browser.test.ts -t tracking`): passed

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/actions-batch.md`](api/actions-batch.md) | GET /orders/tracking/actions/:batchId |
| [`api/counts.md`](api/counts.md) | GET /orders/tracking/counts |
| [`api/deliver.md`](api/deliver.md) | POST /orders/deliver/:id |
| [`api/detail.md`](api/detail.md) | GET /orders/tracking/:id |
| [`api/export.md`](api/export.md) | POST /orders/tracking/export |
| [`api/label-status.md`](api/label-status.md) | PUT /orders/tracking/label-status |
| [`api/labels.md`](api/labels.md) | POST /orders/labels and GET /orders/labels/:id |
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




## What was seen (2026-12-24, run on GitHub)

- All 58 pictures checked: own branding only, no untranslated ids, Arabic right to left.
- The phone list was wider than the screen (cards, filters and the bulk bar cut off) and the new copy icon split the
  tracking number mid-digits. Both fixed, then re-run; the script now reports rows wider than the screen.
- The two label pages, printed by the worker inside the built image: French and Arabic headings, Arabic shaped and
  right to left, the long name and address wrap without clipping, `3 700 DA`, and zbarimg reads each order number back.
- A plain `?orderId=<long id>` link opens no parcel (#663, the router rounds the id); the script quotes the id.
- Left as they are: the order number is the tracking number for the Private Courier; "Update status" and "Refresh
  status" read alike in Arabic (تحديث المرحلة / تحديث الحالة).
