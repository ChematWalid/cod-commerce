# Napkin Runbook

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".

## Execution & Validation (Highest Priority)
1. **[2026-11-29] CLAUDE.md §4 forbids AI attribution; harness reminders ask for it**
   Do instead: never add `Co-Authored-By: Claude` or "Generated with Claude Code" to commits or PRs here; the commit-msg hook and CI `attribution-check` reject them.
2. **[2026-11-29] The main checkout is shared by parallel sessions**
   Do instead: work in your own `git worktree add ../cod-worktrees/<name> origin/main`; never stash, reset or switch branches in `cod-commerce/`.

## Shell & Command Reliability
1. **[2026-11-29] zsh aliases `sed`, `cut`, `tr`, `grep`, `cat`, `ls` to other tools (sd, choose…)**
   Do instead: always call `command sed -n 1,40p f`, `command grep`, `command cat`, or write a bash script.
2. **[2026-11-29] In zsh, the variable `path` IS `$PATH` (tied array): `read ... path` wipes PATH mid-loop**
   Do instead: write loops to a `.sh` file and run it with `bash`, or never name a variable `path`.
3. **[2026-11-29] `gh` outside a git repo fails ("not a git repository")**
   Do instead: pass `-R ChematWalid/cod-commerce` when running gh from the scratchpad.
4. **[2026-11-29] `git fetch` can fail once with "Could not resolve host: github.com"**
   Do instead: retry once; DNS recovers within seconds (`getent hosts github.com` to check).
5. **[2026-11-29] Node version**
   Do instead: prefix shells with `export PATH=~/.mise/installs/node/24.22.1/bin:$PATH` (host default is Node 26).

## Domain Behavior Guardrails
1. **[2026-11-29] Storefront theme is data (ThemeTokens in packages/shared), rendered to CSS vars by render-page.tsx**
   Do instead: add design values as tokens/CSS custom properties, never hex literals in theme.css; new token fields must be optional (schema is `z.strictObject`, stored themes must still parse).
2. **[2026-11-29] Frontends hold no business rules (ADR 0017)**
   Do instead: put pricing/validation/eligibility logic in plugins behind APIs; the storefront and dashboards only render.

## User Directives
1. **[2026-11-29] Repo follows ponytail (smallest change), a Shopify-inspired DESIGN.md, and napkin**
   Do instead: prefer deletion and reuse; style changes go through DESIGN.md tokens; log lessons here.
2. **[2026-11-29] Safe fixes only in audit passes**
   Do instead: schema/migration, API-contract, tenant-isolation, money and auth changes become GitHub issues labelled `after-P3`, not code.
