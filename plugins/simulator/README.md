# `plugins/simulator`: product studies (P6.S5)

A business saves what it expects of a product and sees what a day of ads would earn. The calculation is
`calculateStudy` in `packages/shared/src/simulator/calculate.ts`, used by the server (results are worked out on every
read, never stored) and by the dashboard (live results).

## Inputs

Money is whole DZD, except the ad budget per day and ad cost per order, which are US dollars (2 decimals). The USD rate
is DZD per dollar. Budget, fixed costs and results are per day. The delivery fee difference is the buyer's delivery fee
minus the carrier's charge, so it may be negative. A returned parcel is restocked: it costs packaging and the return
fee, not the product.

## Formulas

With `c` = confirmation rate / 100, `d` = delivery rate / 100, `a` = ad cost per order × USD rate,
`B` = ad budget per day × USD rate, `F` = fixed costs per day:

| Result                    | Formula                                                                 |
| ------------------------- | ----------------------------------------------------------------------- |
| margin per order (`m`)    | `c·d·(sale − buy − codFee + difference) − c·(1−d)·returnFee − c·packaging` |
| orders per day            | `B / a`                                                                 |
| delivered per day         | `orders·c·d`                                                            |
| profit per day            | `orders·(m − a) − F`                                                    |
| profit per order          | `profit / orders`                                                       |
| profit per delivered      | `profit / delivered`                                                    |
| cost per delivered        | `sale − profit per delivered`                                           |
| break-even ad cost (DZD)  | `m` when `F = 0`, else `m·B / (B + F)`                                  |
| break-even ad cost (USD)  | the DZD figure before rounding / USD rate                               |

A result is empty (`null`) when it cannot be worked out: nothing to divide by; no break-even cost when `m ≤ 0`, or when
there are fixed costs and no budget; or a figure too large to state exactly.

## Rounding

The arithmetic is exact (integer fractions); only the answers are rounded.

- DZD amounts: to the nearest dinar, a half going up (towards the larger number, also below zero).
- Both break-even costs: down, so they are never overstated (USD to 2 decimals).
- Orders and delivered per day: 1 decimal.
- Cost per delivered is `sale − rounded profit per delivered`, so the two always add up.

## Worked scenarios

From `packages/shared/tests/simulator.test.ts`. Shared inputs: buy 1000, sale 3000, packaging 50, COD fee 0, return fee
200, delivery fee difference 0, fixed costs 1000, budget $20, rate 250, confirmation 50 %.

| Result                 | Profitable ($1 per order, delivery 60 %) | Losing ($2 per order, delivery 60 %) | Nothing delivered ($1, delivery 0 %) |
| ---------------------- | ---------------------------------------- | ------------------------------------ | ------------------------------------ |
| margin per order `m`   | 535                                      | 535                                  | −125                                 |
| orders per day         | 20                                       | 10                                   | 20                                   |
| delivered per day      | 6                                        | 3                                    | 0                                    |
| profit per day         | 4700                                     | −650                                 | −8500                                |
| profit per order       | 235                                      | −65                                  | −425                                 |
| profit per delivered   | 783                                      | −217                                 | empty                                |
| cost per delivered     | 2217                                     | 3217                                 | empty                                |
| break-even ad cost     | 445 DZD ($1.78)                          | 445 DZD ($1.78)                      | empty                                |

## Defaults

A new study starts with the business's return fee from the finance settings, for a reader who holds
`finance.carrier-cash.view` on every store; anyone else gets the product default of
`packages/shared/src/finance/defaults.json`. The COD fee comes from `infrastructure/study-defaults.json` and the USD rate
from the business's newest study (empty before the first one).

## Limits and permissions

At most 200 studies per business. Create and duplicate need an `Idempotency-Key` header (a uuid): a repeated key answers
the first study and saves nothing (D6509). `finance.study.view` reads, `finance.study.manage` creates and updates, duplicating
needs both, `finance.study.delete` deletes; each is required on every active store of the business.
