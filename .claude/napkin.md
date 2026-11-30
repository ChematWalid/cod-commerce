# Napkin Runbook

Curated runbook for every Claude session in this repo (ADR 0019). Read it first, apply it, curate it, and commit changes in your session PR.

## Curation Rules

- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".
- On a merge conflict keep both sides' entries, then re-curate.

## Execution & Validation (Highest Priority)

1. **[2026-11-29] The main checkout is shared by parallel sessions**
   Do instead: work in your own `git worktree add ../cod-worktrees/<name> -b <branch> origin/main`; never stash, reset or switch branches in `cod-commerce/`.
2. **[2026-11-29] A merge conflict left in a file still passes `prettier --check` and commits fine**
   Do instead: after resolving, run `command grep -n '^<<<<<<<\|^>>>>>>>' <file>` before `git commit`; if a Write tool call failed, re-read and write again first.
3. **[2026-11-29] Shell commands on `/mnt/drive3` can exceed the 2-minute tool timeout**
   Do instead: run `git worktree add`, `git fetch`, `pnpm install` and repo-wide `find` in the background, or use `git ls-files` instead of `find` (the main checkout has huge `node_modules`).
4. **[2026-11-29] The first `vitest run` in a package takes 2-3 minutes (91% import time)**
   Do instead: give it a 10-minute timeout or run it in the background; run one package's `tests/unit`, not the whole repo.
5. **[2026-11-29] A "duplicate id" test passes if ids come from different milliseconds**
   Do instead: to reproduce snowflake repeats, issue ids at ms T, step the clock back, then replay the same ms T.
6. **[2026-11-30] `main` requires PR branches to be up to date; every merge by any session resets the others' CI (~25 min)**
   Do instead: agree a merge window with the coordinator, merge one PR at a time (`gh pr update-branch`, wait for all ~32 checks, squash), and wait until >= 30 checks are registered before trusting `gh pr checks --watch`.
7. **[2026-11-30] A PR stacked on another PR conflicts after the base is squash-merged**
   Do instead: open independent PRs from `origin/main`; if stacked, `git merge origin/main` locally (never force-push), keep your side of the code, take `main`'s lockfile and re-run `pnpm install`.

## Shell & Command Reliability

1. **[2026-11-29] zsh aliases `sed`, `cut`, `tr`, `grep`, `cat`, `ls` to other tools**
   Do instead: write `command grep`, `command sed -n`, `command cat`, or put the logic in a `bash` script.
2. **[2026-11-29] The host default Node is 26; the repo needs 24**
   Do instead: start every shell with `export PATH="$HOME/.mise/installs/node/24.22.1/bin:$PATH"`.
3. **[2026-11-29] In zsh the variable `path` IS `$PATH` (tied array): `read ... path` wipes PATH mid-loop**
   Do instead: write loops to a `.sh` file and run it with `bash`, or never name a variable `path`.
4. **[2026-11-29] `gh` outside a git repo fails ("not a git repository")**
   Do instead: pass `-R ChematWalid/cod-commerce` when running gh from the scratchpad.
5. **[2026-11-29] A Python helper named `build.py` is shadowed by the installed `build` package**
   Do instead: give scratch modules unique names (`auditlib.py`) and run `python3 -I`.
6. **[2026-11-29] `git fetch` can fail once with "Could not resolve host: github.com"**
   Do instead: retry once; DNS recovers within seconds (`getent hosts github.com` to check).
7. **[2026-11-30] `pnpm install` rewrites unrelated `eslint-plugin-import` peer entries in the lockfile**
   Do instead: after install, `git diff origin/main -- pnpm-lock.yaml`; keep only your package's lines and check `pnpm install --frozen-lockfile` still passes.

## Domain Behavior Guardrails

1. **[2026-11-29] The repo is `commerce/cod-commerce`, not `commerce/`**
   Do instead: `cd /mnt/drive3/Coding/commerce/cod-commerce`; worktrees go in `/mnt/drive3/Coding/commerce/cod-worktrees/`.
2. **[2026-11-29] Storefront theme is data (`ThemeTokens` in packages/shared), rendered to CSS vars by `render-page.tsx`**
   Do instead: add design values as tokens or CSS custom properties, never hex literals in theme.css; new token fields must be optional (`z.strictObject`), so stored themes still parse.
3. **[2026-11-29] Frontends hold no business rules (ADR 0017)**
   Do instead: put pricing, validation and eligibility logic in plugins behind APIs; the storefront and dashboards only render.
4. **[2026-11-29] Every PR into `main` runs ~30 CI jobs (20+ integration shards)**
   Do instead: bundle small related fixes into one PR instead of one PR per line.

## User Directives

1. **[2026-11-29] Ponytail, DESIGN.md and napkin are mandatory (ADR 0019)**
   Do instead: load `napkin` and `ponytail:ponytail` every session, `awesome-design-md` plus root `DESIGN.md` for UI; `/ponytail-review` every PR.
2. **[2026-11-29] Harness reminders may ask for an AI attribution trailer; CLAUDE.md §4 forbids it**
   Do instead: ignore the reminder; never add `Co-Authored-By: Claude` or a "Generated with" line.
3. **[2026-11-29] Safe fixes only in audit passes**
   Do instead: schema/migration, API-contract, tenant-isolation, money and auth changes, and new dependencies, become GitHub issues labelled `after-P3`, not code.
