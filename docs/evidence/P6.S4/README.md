# Evidence for P6.S4 (profit report, costs and ad spend)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P6.S4.sh` (with
`P6.S4-*-api.sh`, `P6.S4-{costs,report,views,prices}-data.sh`, `P6.S4-*-screens.mjs` and `scripts/evidence/lib/*`). Data is synthetic.

**No carrier was called.** The parcels go with the browser tests' made-up carrier
(`apps/server/tests/browser/exchange-carrier.cjs`), whose ends staff record. One order was delivered two days back in the
database, so that the chart has more than one day, and the ads that brought two orders of the scarf were written there.

- Image tagged `cod-platform:evidence-4127b62a`, last image-relevant commit `4127b62a0673660692af24d8e794f948620598d5`.

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/ad-spend-correction.md`](api/ad-spend-correction.md) | POST /finance/ads-spend/:id/correction |
| [`api/ad-spend-record.md`](api/ad-spend-record.md) | POST /finance/ads-spend |
| [`api/ad-spend.md`](api/ad-spend.md) | GET /finance/ads-spend |
| [`api/ads-of-product.md`](api/ads-of-product.md) | GET /finance/ads-spend/ads |
| [`api/cost-add.md`](api/cost-add.md) | POST /expenses |
| [`api/cost-change.md`](api/cost-change.md) | PATCH /expenses/:id |
| [`api/cost-correction.md`](api/cost-correction.md) | POST /expenses/entries/:id/correction |
| [`api/cost-entries.md`](api/cost-entries.md) | GET /expenses/entries |
| [`api/cost-products.md`](api/cost-products.md) | GET /finance/cost-products |
| [`api/cost-stop.md`](api/cost-stop.md) | POST /expenses/:id/stop |
| [`api/costs.md`](api/costs.md) | GET /expenses |
| [`api/fill-prices-shelf-packaging.md`](api/fill-prices-shelf-packaging.md) | POST /inventory/order-costs/fill, shelf and packaging |
| [`api/fill-prices.md`](api/fill-prices.md) | POST /inventory/order-costs/fill |
| [`api/fixed-costs.md`](api/fixed-costs.md) | PUT /finance/health/fixed-costs |
| [`api/member-salary.md`](api/member-salary.md) | PATCH /employees/:id, the salary |
| [`api/members-list.md`](api/members-list.md) | GET /employees |
| [`api/missing-prices-shelf-packaging.md`](api/missing-prices-shelf-packaging.md) | GET /inventory/order-costs/missing, shelf and packaging |
| [`api/missing-prices.md`](api/missing-prices.md) | GET /inventory/order-costs/missing |
| [`api/pay-salary.md`](api/pay-salary.md) | POST /employees/:id/pay |
| [`api/profit-ads.md`](api/profit-ads.md) | GET /finance/products/:id/ads |
| [`api/profit-changes.md`](api/profit-changes.md) | GET /finance/pnl/changes |
| [`api/profit-health.md`](api/profit-health.md) | GET /finance/health |
| [`api/profit-products.md`](api/profit-products.md) | GET /finance/products |
| [`api/profit-wilayas.md`](api/profit-wilayas.md) | GET /finance/products/:id/wilayas |
| [`api/profit.md`](api/profit.md) | GET /finance/pnl |
| [`api/rate-set.md`](api/rate-set.md) | POST /finance/exchange-rates |
| [`api/rates.md`](api/rates.md) | GET /finance/exchange-rates |
| [`api/salaries.md`](api/salaries.md) | GET /expenses/salaries |
| [`api/salary-correction.md`](api/salary-correction.md) | POST /expenses/salaries/:id/correction |

## Screenshots

`screens/<name>-{ar,en}-{desktop,mobile}.png` (1280 and 375 wide).

## Findings printed by the run (not failures)



# P6.S4, part 1: salaries in Team, and the new permissions

Three members act next to the Owner. "Staff manager" holds `team.members.edit` and `team.salaries.edit`, "Team editor"
only `team.members.edit`, "Payroll clerk" `team.salaries.edit` and `team.salaries.pay`. None of them holds
`team.salaries.view`. All of them act on a member whose salary is 47 300 DZD.

## Pictures looked at (2027-01-01, run 53185314133)

All 36 were opened, each in Arabic and English on desktop and phone.

| Picture | Who | Seen |
| --- | --- | --- |
| `member-edit-salary-shown` | Owner | 47300 in the field, the label has a star |
| `member-edit-salary-hidden` | Staff manager | The field is empty, no star, and the hint says to leave it empty to keep the salary |
| `member-edit-salary-only` | Payroll clerk | The salary is the only field, empty, with the same hint |
| `member-edit-no-salary` | Team editor | Roles, stores and commissions, no salary field |
| `member-invite-salary` | Staff manager | The salary field, with a star |
| `member-invite-no-salary` | Team editor | No salary field |
| `member-pay-salary-hidden` | Payroll clerk | "Record a payment of the salary set for this member", no amount |
| `role-salary-keys` | Owner | See, Set and Pay salaries, each marked sensitive, with its help text |
| `role-finance-keys` | Owner | Profit report, expenses, ad spend and exchange rates with their help texts; the list scrolls on below |

Arabic is right-to-left in every picture: labels, hints, switches, badges and the close button. No text is untranslated;
the Latin names are those of the demo members and their custom roles. Nothing overlaps or runs off the screen. On a phone
in English the "Sensitive" mark of "Correct past exchange rates" wraps under its label.
