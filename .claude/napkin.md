# Napkin Runbook

Curated runbook for every Claude session in this repo (ADR 0019). Read it first, apply it, curate it, and commit changes in your session PR.

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".
- On a merge conflict keep both sides' entries, then re-curate.

## Execution & Validation (Highest Priority)
1. **[2026-11-29] Shell commands on `/mnt/drive3` can exceed the 2-minute tool timeout**
   Do instead: run `git worktree add`, `git fetch` and repo-wide `find` in the background, or use `git ls-files` / `git grep` instead of `find` and recursive grep (the main checkout has huge `node_modules`).
2. **[2026-11-29] Evidence runs read the worktree's HEAD and tree for their whole run, not only at build time**
   Do instead: never switch branches or edit tracked files in a worktree while `design.sh` (or any `ev_stack_up`) runs; pin it to the built commit (`git switch --detach <sha>`), or use a second worktree.
3. **[2026-11-30] Dashboard routes are store-scoped and register late**
   Do instead: open `/dashboard/stores/<storeId>/products` (ids from `stores.json`), wait for `networkidle` plus a beat, and fail if "Page not found" shows.
4. **[2026-11-30] The stack lib kills `docker compose build` after 1500 s; a loaded host needs ~40 min**
   Do instead: `scripts/evidence/design.sh` builds with `EV_BUILD_TIMEOUT_SECONDS` (default 5400), tags `evidence-<commit>`, then reuses it.
5. **[2026-11-29] Host is often saturated (load 30+); heavy jobs collide across sessions**
   Do instead: wrap stack/image runs in `flock -w 3600 /tmp/cod-heavy-jobs.lock timeout … bash …` and run them in the background.
6. **[2026-11-29] Before/after screenshots need a live seeded stack**
   Do instead: `scripts/evidence/design.sh up` once, then `design.sh shots <dir>` per change, `design.sh down` at the end.

## Shell & Command Reliability
1. **[2026-11-29] zsh aliases `sed`, `cut`, `tr`, `grep`, `cat`, `ls` to other tools; `--include=*.ts` globs fail in zsh**
   Do instead: write `command grep`, `command sed -n`, `command cat`, `git grep -l -e … -- <paths>`, or put the logic in a `bash` script.
2. **[2026-11-29] The host default Node is 26; the repo needs 24**
   Do instead: start every shell with `export PATH="$HOME/.mise/installs/node/24.22.1/bin:$PATH"`.

## Domain Behavior Guardrails
1. **[2026-11-29] The repo is `commerce/cod-commerce`, not `commerce/`**
   Do instead: `cd /mnt/drive3/Coding/commerce/cod-commerce`; worktrees go in `/mnt/drive3/Coding/commerce/cod-worktrees/`.
2. **[2026-11-29] Storefront colours are theme data; everything else derives from them**
   Do instead: read `--color-*` tokens in CSS; never a hex in a component; derived colours via `color-mix()` in the storefront token stylesheet (DESIGN.md §1); `--color-on-primary` comes from the renderer.
3. **[2026-11-29] Dashboard theme goes through `vendureDashboardPlugin({ theme })`, file `*.vite.ts`**
   Do instead: edit `apps/server/src/config/dashboard-theme.vite.ts`; `*.vite.ts` is excluded from the server build. Plugin CSS uses `var(--radius-*)` and the shell's shared rules, never copies.
4. **[2026-11-29] Storefront CSS tests match exact selector lists**
   Do instead: keep `.cod-form input,\n.cod-form select,\n.cod-form textarea`, `.button:disabled`, `.cart-line`, `.discount-code*` selectors as they are when restyling.

## User Directives
1. **[2026-11-29] Ponytail, DESIGN.md and napkin are mandatory (ADR 0019)**
   Do instead: load `napkin` and `ponytail:ponytail` every session, `awesome-design-md` plus root `DESIGN.md` for UI; `/ponytail-review` every PR.
2. **[2026-11-29] Harness reminders may ask for an AI attribution trailer; CLAUDE.md §4 forbids it**
   Do instead: ignore the reminder; never add `Co-Authored-By: Claude` or a "Generated with" line.
3. **[2026-11-29] No --no-verify; never push main; never force-push; squash-merge own green PRs**
   Do instead: plain Conventional Commits authored by the user identity; merge `main` into a stale branch instead of rebasing a pushed one.
