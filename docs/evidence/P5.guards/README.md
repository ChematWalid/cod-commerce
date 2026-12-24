# Evidence for the P5 guard fixes (issues 618, 619, 626)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P5.guards.sh` (with
`P5.guards-screens.mjs`). Data is synthetic; no carrier is called. Returns have no screen here: the dashboard shows no
address on a return.

- Image tagged `cod-platform:evidence-cd19ba4e`, last image-relevant commit `cd19ba4efd36bb4ee75c0854a739c24b63ff16f0`.

## Findings printed by the run (not failures)



## What was seen

All 24 screenshots were opened. Order cards fit a phone in Arabic and English; the addresses read in the right order
(order page and tracking drawer); the block dialog keeps its button off until a cancel reason is chosen; a finished
order is counted as refused when assigning. No third-party product name was seen. Store data (the reason "أخرى", the
Arabic product name) shows as entered in the English UI.

Seen and left to issues: "1 orders" on the buyer card (Arabic "1 طلبات"); money written as "DZD 3,700" in the list and
"3,700 DA" on the order page (#597); an Arabic product name after "1 ×" reorders in the English tracking drawer; the
block dialog says the placed order stays as it is while "also cancel" is ticked.
