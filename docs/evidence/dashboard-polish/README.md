# Dashboard polish (design review follow-up, 2026-11-30)

Screens of the merchant dashboard after the fixes of the design review of `screenshots/app-design/current/dashboard-*`.
They come from the live evidence stack (`scripts/evidence/design.sh up`, demo seed, synthetic data) with the dashboard
served by `vite dev` from the PR branch. Re-run the full set with
`DESIGN_SCREENS=dashboard bash scripts/evidence/design.sh shots <dir>`.

- `shell-*`: the slim verify-email bar (inline form on desktop, "Enter code" on a phone), no trial placeholder line,
  the top-bar chips no longer greyed out, the Home empty state, General settings on the full-width rule with its
  disabled Save readable in dark mode, and the active-nav marker inside its pill.
- `lists-*`: one list layout (title-row action, shared search and toolbar), phone rows that keep key facts, the Offers
  empty state and the collection image placeholder.
