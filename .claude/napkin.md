# Napkin Runbook

<<<<<<< HEAD
=======
Curated runbook for every Claude session in this repo (ADR 0019). Read it first, apply it, curate it, and commit changes in your session PR.

>>>>>>> origin/main
## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".
<<<<<<< HEAD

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
=======
- On a merge conflict keep both sides' entries, then re-curate.

## Execution & Validation (Highest Priority)
1. **[2026-11-29] Shell commands on `/mnt/drive3` can exceed the 2-minute tool timeout**
   Do instead: run `git worktree add`, `git fetch` and repo-wide `find` in the background, or use `git ls-files` instead of `find` (the main checkout has huge `node_modules`).

## Shell & Command Reliability
1. **[2026-11-29] zsh aliases `sed`, `cut`, `tr`, `grep`, `cat`, `ls` to other tools**
   Do instead: write `command grep`, `command sed -n`, `command cat`, or put the logic in a `bash` script.
2. **[2026-11-29] The host default Node is 26; the repo needs 24**
   Do instead: start every shell with `export PATH="$HOME/.mise/installs/node/24.22.1/bin:$PATH"`.

## Domain Behavior Guardrails
1. **[2026-11-29] The repo is `commerce/cod-commerce`, not `commerce/`**
   Do instead: `cd /mnt/drive3/Coding/commerce/cod-commerce`; worktrees go in `/mnt/drive3/Coding/commerce/cod-worktrees/`.

## User Directives
1. **[2026-11-29] Ponytail, DESIGN.md and napkin are mandatory (ADR 0019)**
   Do instead: load `napkin` and `ponytail:ponytail` every session, `awesome-design-md` plus root `DESIGN.md` for UI; `/ponytail-review` every PR.
2. **[2026-11-29] Harness reminders may ask for an AI attribution trailer; CLAUDE.md §4 forbids it**
   Do instead: ignore the reminder; never add `Co-Authored-By: Claude` or a "Generated with" line.
>>>>>>> origin/main
