# Evidence for P6.S4 (profit report, costs and ad spend)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P6.S4.sh` (with
`P6.S4-*-api.sh`, `P6.S4-*-screens.mjs` and `scripts/evidence/lib/*`). Data is synthetic.

- Image tagged `cod-platform:evidence-1fff9fb9`, last image-relevant commit `1fff9fb9d8c96a1d7c268ad78333c1e0abc90e6e`.

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/member-salary.md`](api/member-salary.md) | PATCH /employees/:id, the salary |
| [`api/members-list.md`](api/members-list.md) | GET /employees |
| [`api/pay-salary.md`](api/pay-salary.md) | POST /employees/:id/pay |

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
