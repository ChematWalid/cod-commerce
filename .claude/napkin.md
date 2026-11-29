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
