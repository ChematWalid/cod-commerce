# Napkin Runbook

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".

## Execution & Validation (Highest Priority)
1. **[2026-11-29] Evidence image builds copy the working tree, not the commit**
   Do instead: keep the tree clean (commit or switch) until the log shows the big `transferring context: …MB … done`; only then edit again.
2. **[2026-11-29] Host is often saturated (load 30+); heavy jobs collide across sessions**
   Do instead: wrap stack/image runs in `flock -w 3600 /tmp/cod-heavy-jobs.lock timeout … bash …` and run them in the background.
3. **[2026-11-30] The stack lib kills `docker compose build` after 1500 s; a loaded host needs ~40 min**
   Do instead: `design.sh` builds with `EV_BUILD_TIMEOUT_SECONDS` (default 5400) and tags `evidence-<commit>`, then reuses it.
4. **[2026-11-29] Before/after screenshots need a live seeded stack**
   Do instead: `scripts/evidence/design.sh up` once (builds HEAD, seeds), then `design.sh shots <dir>` per change, `design.sh down` at the end.

## Shell & Command Reliability
1. **[2026-11-29] zsh aliases `grep/sed/cat/ls`; `--include=*.ts` globs fail in zsh**
   Do instead: `command grep`, or `git grep -l -e … -- <paths>` (also far faster than recursive grep on drive3).
2. **[2026-11-29] Node 24 is not the default node**
   Do instead: `export PATH=$HOME/.mise/installs/node/24.22.1/bin:$PATH` at the top of every shell.

## Domain Behavior Guardrails
1. **[2026-11-29] Storefront colours are theme data; everything else derives from them**
   Do instead: read `--color-*` tokens in CSS; never a hex in a component; derived colours via `color-mix()` in `styles/tokens.css` (DESIGN.md §1).
2. **[2026-11-29] Dashboard theme goes through `vendureDashboardPlugin({ theme })`, file `*.vite.ts`**
   Do instead: edit `apps/server/src/config/dashboard-theme.vite.ts`; `*.vite.ts` is excluded from the server build.
3. **[2026-11-29] `theme-css.test.ts` matches exact selector lists across `src/theme/styles/*.css`**
   Do instead: keep `.cod-form input,\n.cod-form select,\n.cod-form textarea`, `.button:disabled`, `.cart-line`, `.discount-code*` selectors as they are when restyling.

## User Directives
1. **[2026-11-29] No AI attribution in commits/PRs; no --no-verify; never push main; squash-merge own green PRs**
   Do instead: plain Conventional Commits authored by the user identity.
