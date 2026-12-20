# Evidence for the P4 phase end (#521 bidi numbers, #525 ban standing on orders)

Produced by `scripts/evidence/P4-phase-end.sh` (with `P4-phase-end-screens.mjs`, and `P4.S5b-screens.mjs` and `P4.S4-screens.mjs` for the merge toast and the team load) from `phase/P4` at 8b67df84: one image, one live stack, synthetic data. Desktop 1280 and phone 375, Arabic (RTL) and English. The `*-assertions.txt` files are the browser runs' own output (the toast text, the phone hint, the banned row, the ban dialog).

| Screen | What it shows |
| --- | --- |
| `screens/list-merged-<lang>-<vp>.png` | the orders list right after "Merge duplicate": the success toast with both order numbers and the new total |
| `screens/create-form-<lang>-<vp>.png` | the new-order form with the phone hint under Phone |
| `screens/dist-default-ar-<vp>.png` | Team, Order distribution: the team load table (Karim `0 / 3`) |
| `screens/orders-banned-<lang>-<vp>.png` | the orders list narrowed to a banned buyer, with the Banned chip |
| `screens/order-banned-<lang>-<vp>.png` | that buyer's order page with "This buyer is banned: Fake orders" |
| `screens/ban-dialog-<lang>-<vp>.png` | another buyer's order page after a click on Ban: the customers block dialog |

Not shot: the capped order-tab count ("123+"): the cap is 1000 (`ORDER_COUNT_CAP`), so it needs over 1000 orders.
