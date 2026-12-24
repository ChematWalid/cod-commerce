# Evidence for issues 596 and 599 (Arabic screens, contrast, the received page)

Screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P5.polish.sh` (with
`P5.polish-screens.mjs` and the storefront part of `P4.S5-screens.mjs`). Data is synthetic; no carrier is called. Contrast
is measured from the theme tokens in `apps/server/tests/unit/dashboard-theme.test.ts`.

- Image tagged `cod-platform:evidence-ebca1a38`, last image-relevant commit `ebca1a38f0a6a42979588b5f075b548583cf4cb2`.

## Findings printed by the run (not failures)

- filters-panel-ar-desktop: columns with two edges: الحالة
- filters-panel-en-desktop: columns with two edges: Status

## Seen by eye (2026-12-24, all 36 pictures)

| Picture | What it shows |
| --- | --- |
| `{ar,en}-received` | The Success band with the thanks, the amount to pay, and that the order has no number yet and we will call; the band's edge is on the start side in both directions. |
| `customers-list`, `customer-detail` | In Arabic every header and value of a column starts at the right edge; phone numbers read `+213…`; money keeps its order. |
| `distribution` | The exceptions and the team load line up under their headers in both languages; on a phone they are cards. |
| `statuses`, `status-dialog`, `status-dialog-dark` | The nine colours can be told apart, pink from red and orange from amber too, in light and dark. |
| `filters-panel` | The close button is at the end of the title row and clear of the title, also in Arabic on a phone. |
| `spam-rules` | The words of the warning badge are dark on their tint. |

On a phone nothing touches the edge of the screen. No name or logo of a third party, no raw message id.

The two findings about the Status column of the orders list are not faults: the script measures the colour dot, which sits
inside the padding of its pill.

Fixed after the first look: Chromium does not know `text-align: match-parent`, so the Arabic columns still had two edges,
and the headers of the exceptions sat 12 px beside their values.

Left as it is: in Arabic a digit next to an Arabic letter looks smaller than the others (`3 700 د.ج`), noted on issue 597.
