# Napkin Runbook

Curated runbook for every Claude session in this repo (ADR 0019). Read it first, apply it, curate it, and commit changes in your session PR.

## Curation Rules

- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".
- On a merge conflict keep both sides' entries, then re-curate.

## Execution & Validation (Highest Priority)

1. **[2026-11-30] The `browser` workflow never runs on PRs; green PR checks let it go red on `main` for 8 merges (#471)**
   Do instead: before squash-merging any UI or browser-test change into `main`, `gh workflow run browser --ref <branch>` and wait for all four jobs green; reproduce a CI-only layout failure by logging measurements from the test in that run (no 40-min local build).
   In Playwright, `pressed: false` also matches plain buttons (a close button while the screen loads): name the button too (2026-12-29).
   A new REST route in `RETURN_ROUTES` turns `browser (exchange)` red until `api.exchange.test.ts` calls it; `page.waitForResponse` can catch the request a dialog sends as it opens, so wait for its result before the click (2026-12-29).
   GitHub keeps one waiting `browser` run per branch: a second dispatch cancels the one that waits. Start the evidence run first, the browser run once it is running (2027-01-02).
   A walk that waits for `aria-busy` to end hangs on a button that is only blocked: use the modal's `submit.blocked` (2027-01-02).
   To run it without cancelling the PR's CI, push the same commit to a side branch and dispatch there (2026-12-24). In a test: set the language after each sign-in with `setDisplayLanguage`, since the account keeps the one the test before it chose (2027-01-02); switch at desktop width (a phone hides the menu), and open the page at the width you shoot (a resize empties forms, issue 664). A made-up carrier for a walk: `apps/server/tests/browser/exchange-carrier.cjs`. A job cut at its time limit is not proof of a hang: read the step times (`gh run view <id> --json jobs`); checkout alone once took 362 s (2026-12-28). A healthy checkout takes under 20 s; a silent one is cut after 1 min and tried once more (issue 806), and its step log carries `GIT_TRACE_CURL`: read the last `== Info` line.
2. **[2026-11-29] The main checkout is shared by parallel sessions**
   Do instead: work in your own `git worktree add ../cod-worktrees/<name> -b <branch> origin/main`; never stash, reset or switch branches in `cod-commerce/`.
3. **[2026-11-29] Shell commands on `/mnt/drive3` can exceed the 2-minute tool timeout**
   Do instead: run `git worktree add`, `git fetch`, `pnpm install` and repo-wide `find` in the background, or use `git ls-files` / `git grep` instead of `find` and recursive grep (the main checkout has huge `node_modules`; never recurse into `node_modules`).
4. **[2026-11-29] Evidence runs read the worktree's HEAD and tree for their whole run, not only at build time**
   Do instead: never switch branches or edit tracked files in a worktree while `design.sh` (or any `ev_stack_up`) runs; pin it to the built commit (`git switch --detach <sha>`), or use a second worktree.
5. **[2026-11-29] Host is often saturated (load 30+); heavy jobs collide across sessions**
   Do instead: wrap stack/image runs in `flock -o -w 3600 /tmp/cod-heavy-jobs.lock timeout … bash …` and run them in the background. `-o` matters: without it a server the script starts inherits the lock and holds it after the script ends (2026-12-22). Never run `pnpm test:arch` beside an e2e boot: its ESLint config-load hooks (30 s) and workspace scans time out; run it alone (`--fileParallelism=false` for a rerun of the failed files). For a change over several plugins, typecheck only the changed files: a scratch tsconfig that extends `packages/config/tsconfig.vendure.json`, lists them in `files` and sets `typeRoots`; whole plugins passed the 280 s limit where this finished.
6. **[2026-11-30] Dashboard routes are store-scoped and register late**
   Do instead: open `/dashboard/stores/<storeId>/products` (ids from `stores.json`), wait for `networkidle` plus a beat, and fail if "Page not found" shows. A dashboard `PageBlock` must be a direct child of `PageLayout`; wrapped in a component it renders nothing (P4.S4).
7. **[2026-11-29] The first `vitest run` in a package takes 2-3 minutes (91% import time)**
   Do instead: give it a 10-minute timeout or run it in the background; run one package's `tests/unit`, not the whole repo.
   `the database system is in recovery mode` / `Connection terminated unexpectedly` in every suite = the test Postgres (`cod-postgres-1`) crashed and is fsyncing for minutes: poll `docker exec cod-postgres-1 pg_isready` and rerun, never debug the code.
   Plugin integration suites all bind port 3050 and (via `withPartitionedSchemas`) one DB `e2e_partitioned_schema_ts`: run one at a time, wait on `ss -ltn | grep ':3050 '` (never `ps | grep vitest`: it matches your own wait loop). A suite failing in setup with `relation "zone" does not exist` (all tests skipped) is a shared-DB setup race: rerun it once before debugging.
8. **[2026-11-30] `main` requires PR branches to be up to date; every merge by any session resets the others' CI (~25 min)**
   Do instead: agree a merge window with the coordinator, merge one PR at a time (`gh pr update-branch`, then squash only once all 32 checks are registered and green: at 30 the merge is still BLOCKED). Still BLOCKED with every check green: the ruleset wants each review thread resolved (Copilot opens some); list them with `gh api graphql` `reviewThreads`, fix or answer, then `resolveReviewThread`.
   A push while the PR conflicts with its base starts no CI run: merge the base first, then push (2026-12-28).
9. **[2026-12-04] Several agents committing in one worktree sweep each other's edits into their commits**
   Do instead: each agent stages only its own paths (`git add <paths>` or `git commit --only <paths>`), never `git add -A`/`commit -a`; give UI and evidence agents separate files or a detached worktree. For a file both agents edited, stage only your hunks (`git diff <file>`, keep yours in a scratch patch, `git apply --cached`), then plain `git commit` after checking `git diff --cached --stat`. Never leave anything staged while another agent works (a `git rm` stages at once: `git restore --staged <path>` until your own commit), or their next commit takes it.
   Evidence runs share one compose project (`cod-evidence`): run them from a detached worktree under `flock -w 3600 /tmp/cod-heavy-jobs.lock` and never `docker compose down` it outside that lock (P4.S2 killed P4.S3's run that way).
   `git merge` with uncommitted files, even when it refuses, rewrites and restores every one of them: commit first (2026-12-24).
   A stacked branch conflicts once its base PR is squash-merged: do not resolve by hand. Merge with the real common state: `git merge-tree --write-tree --merge-base=<last commit both have> <branch> origin/phase/P5`, then `git commit-tree <tree> -p <branch> -p origin/phase/P5` (2026-12-24).
10. **[2026-12-04] Typecheck and tests pass but the Docker image build fails: they resolve sibling plugins through `@cod/source` (source), the build through `dist/*.d.ts`**
    The storefront compiles `packages/shared` with `erasableSyntaxOnly`: a constructor parameter property there breaks its build, so run `pnpm --filter @cod/storefront typecheck` after touching shared (2026-12-22).
    Do instead: a `declare module` augmentation (e.g. Vendure `CustomOrderStates`) must sit in a file the entry `index.ts` re-exports, or packages built against `dist` never see it; before a PR run `pnpm --filter "@cod/server..." run build` once when a plugin consumes another plugin's types. The same gap hides a Nest boot fault: a function-typed or defaulted constructor parameter has no provider in the built server, but vitest emits no parameter metadata and passes (P4.S4); register such a class with `useValue`/a factory and boot the built `dist` once.
    A plugin that imports another plugin's entry needs its row in `packages/config/architecture/{rules,order-lane-entries}.ts`, and its tests one in `packages/config/eslint/index.mjs`; a suite that adds `PlatformWebhooksPlugin` to the dispatch kit must drop its internal-only guard, or `/store` answers 404 (`carrier-yalidine/tests/integration/webhook.int.test.ts`, 2026-12-23).
    A dashboard `model/` file that a unit test imports must not import `merchant-shell/shell-api`, not even a type: the plugin's server tsconfig has no JSX and reports the shell's files (2026-12-24).

## Shell & Command Reliability

0. **[2026-12-23] Auth integration tests need Mailpit on 1026/8026 too, and a `| grep | head` wrapper can report success on a red run**
   Do instead: start `axllent/mailpit:v1.33.0` with the Postgres and Valkey throwaways; read the `Tests N passed` line of every suite, never a wrapper's status.
1. **[2026-12-20] Plugin integration tests need a free Postgres and Valkey; the shared `cod-postgres-1`/`cod-valkey-1` are often stopped for weeks or busy**
   Do instead: start throwaway `postgres`/`valkey` containers on free ports with unique names, point the DB/Redis env at them, run one integration file at a time, remove them at the end; never touch `cod-evidence` or other lanes' stacks. The evidence image build can exceed the old 1500 s limit (now 3000 s in `p3-s4-stack.sh`).
   The test server starts its own job worker: a race test that delivers an event itself has a third listener, so leave that queue out of `activeQueues` (`salary-booking.int.test.ts`, 2027-01-02).
   On a loaded host (load 15+) the intake suite's `BOOT_TIMEOUT_MS = 120_000` (`order-intake-http-kit.ts`) times out in `beforeAll` (all tests skipped; `--hookTimeout` does not override it): raise it locally for the run and never commit that (2026-12-20). An integration order meant to hold two product offers needs `combinesWith: { product: true }` on both, or only the better one applies (D2411).
2. **[2026-12-19] Evidence agents tear down or queue the shared `cod-evidence` stack outside the heavy lock; a stray `compose down` killed another lane's run, and two queued copies of one script ran twice**
   Do instead: every `docker compose` on `cod-evidence` (up, down, restart) runs only inside `flock -w 3600 /tmp/cod-heavy-jobs.lock`; before queueing check `ps -eo pid,cmd | grep <script>`; kill a duplicate waiter by its pid.
3. **[2026-12-19] A fresh worktree resolves `plugins/order-ops` only after `pnpm install --frozen-lockfile`; the install can delete tracked fixtures under `packages/config/tests/fixtures/arch/node_modules`**
   Do instead: install once in the background, then `git checkout -- packages/config/tests/fixtures/arch` and check `git status` shows no deletions before committing. Adding dashboard deps (`@lingui/react`, `@vendure/dashboard`, `react`) to a plugin's `package.json` needs a non-frozen `pnpm install --offline`, which also rewrites unrelated peer suffixes in `pnpm-lock.yaml` (`@babel/core`, eslint resolver): `git checkout pnpm-lock.yaml` and hand-add only that plugin's importer entries, copied from `plugins/spam`. A sibling plugin as a dependency: add it to `package.json` and its three importer lines, then `pnpm install --offline --frozen-lockfile --filter <plugin>` takes seconds (2026-12-29).
4. **[2026-11-29] zsh aliases `sed`, `cut`, `tr`, `grep`, `cat`, `ls`, `du`, `ps` to other tools; `--include=*.ts` globs fail in zsh; zsh never word-splits `$FILES` (eslint got one 38-line "file"); a zsh variable named `path` IS `$PATH` (`read ... path` wipes PATH mid-loop)**
   Do instead: write `command grep`, `command sed -n`, `command cat`, `command ps`, `git grep -l -e … -- <paths>`, pipe file lists through `xargs`, or put the logic in a `bash` script. In a plugin run `pnpm test <path>` (no `--`: with it vitest ignores the path and runs the whole suite), not bare `pnpm exec vitest run` (in distribution it hung 6+ min once; `pnpm test`, which passes `--configLoader runner`, finished in 35 s, 2026-12-20). Never name a variable `path`.
   ESLint over the changed files of several plugins in one call runs out of memory: one call per plugin (2026-12-29).
   In bash, `${2:+…}` ends at the first closing brace: build JSON in a variable, not inside the expansion (2027-01-02).
   `tr` is aliased to a translator that sends its text to an outside service: always `command tr` (2026-12-24). `timeout 60 command grep` finds nothing, since `command` is a builtin: use `timeout 60 git grep`.
   zsh reads `$SHA:refs/heads/x` as a modifier (`:r`) and pushes nothing: write `"${SHA}:refs/heads/x"` (2026-12-24).
5. **[2026-11-29] The host default Node is 26; the repo needs 24**
   Do instead: start every shell with `export PATH="$HOME/.mise/installs/node/24.22.1/bin:$PATH"`.
6. **[2026-12-04] A fresh worktree has no `apps/server/.env`: integration tests throw for `QUOTE_HMAC_*` / `DATABASE_URL_DIRECT`**
   Do instead: `set -a; . /mnt/drive3/Coding/commerce/cod-commerce/apps/server/.env; set +a` before `pnpm test:integration` (never copy or print the values).
7. **[2026-12-04] A running `vitest` transforms source lazily: an edit made during its multi-minute boot is what it tests**
   Do instead: to watch a test fail first, wait for that run to end before editing the code under test; a test DB name in use by another session fails the whole file ("being accessed by other users"), so rerun later.
8. **[2026-11-30] `pnpm install` rewrites unrelated `eslint-plugin-import` peer entries in the lockfile**
   Do instead: after install, `git diff origin/main -- pnpm-lock.yaml`; keep only your package's lines and check `pnpm install --frozen-lockfile` still passes.
   After merging a branch that patches a dependency, a new workspace package keeps the old entry and every install fails (2026-12-24, #705): `git grep -A2 "'@vendure/dashboard':" -- pnpm-lock.yaml | grep 'version: 3.8.1' | grep -v patch_hash` must print nothing.
9. **[2026-11-29] `gh` outside a git repo fails ("not a git repository")**
   Do instead: pass `-R ChematWalid/cod-commerce` when running gh from the scratchpad. Job logs of a run still in progress: `gh api --allow-escape-sequences repos/<owner>/<repo>/actions/jobs/<id>/logs > file` (without the flag it prints nothing useful; `gh run view --log-failed` refuses until the run ends).
10. **[2026-11-30] A dashboard image rebuild (~40 min) per UI tweak is far too slow**
   Do instead: keep the evidence stack's api up, run `apps/server` `vite dev` with the Dockerfile's build-stage
   placeholder env plus `TZ=UTC`, `API_PORT` pointing at a tiny same-origin proxy (`/dashboard` → vite, rest → api
   :23100; the api's CORS refuses the vite origin), and shoot with Playwright. First page load takes ~1 min.

## Domain Behavior Guardrails

1. **[2026-12-04] Vendure's `OrderService` finds an order (and checks its stock) on `ctx`'s channel only; `@requirePermission` checks the active channel only**
   Do instead: for an action on a store's order, go through order-ops `ActionStores` (stores holding the permission **and** `orders.view`, assigned-only without `orders.view-all`, D4117), read the order within that reach (404 otherwise), and run Vendure on `ctx.copy(storeChannel)`, which keeps the transaction. Every order flow takes its row locks through `inOrderLockOrder` (`@cod/shared`, D4967): order rows, counters, stock. Prove a lock order deterministically, not with a `Promise.all` race (10 rounds missed it): hold one side's first lock in a `rawConnection.createQueryRunner()` transaction, wait for a `Lock` wait in `pg_stat_activity` (count the waiting sessions: its `query` is cut at 1,024 characters, so `LIKE '%cod_order%'` never matches a wide select, 2026-12-22), then take the second lock (2026-12-20). To force a real 40P01, reuse `deadlockedOnce` (`plugins/order-intake/tests/integration/deadlock-kit.ts`): Postgres looks for a cycle once per wait, after `deadlock_timeout`, so the side meant to lose gets 5 s and the other 60 s (2026-12-22).
   A product made through the catalog API sells when out of stock by default, so no stock or location is ever "short" for it: an integration test that expects `stockShort` or `locationShort` first calls `kit.sellWhenOut(variantId, false)` (2026-12-28).
2. **[2026-12-04] Arabic dashboard lists scramble `+213…` numbers, device keys and "name · date" runs; `break-words` never lowers a table cell's min-content**
   Do instead: wrap every phone, key and code in the shell's `LtrRun`, and isolate buyer names with `<bdi>`, in tables, cards and settings lists alike; use `[overflow-wrap:anywhere]` for names in phone table cells and measure with `table.style.width = 'min-content'` per column when a table overflows.
   A 16+ digit id in a query (`?exchange=<id>`) survives only because the merchant shell quotes it before the router parses it (`exact-ids.ts`, issue 663); a unit test on a round id proves nothing, use one ending in an odd digit (2026-12-24).
3. **[2026-11-29] Storefront theme is data (`ThemeTokens` in packages/shared), rendered to CSS vars by `render-page.tsx`**
   Do instead: read `--color-*` tokens in CSS, never hex literals; derived colours via `color-mix()` in the storefront token stylesheet (DESIGN.md §1); `--color-on-primary` comes from the renderer; new token fields must be optional (`z.strictObject`), so stored themes still parse.
   The same for spam rules (2026-12-24): a stored row is re-parsed by `ruleDraftSchema` on read, and a tighter value check marks the whole rule invalid and off. Clean the old values on read (`withoutDeadPrefixes`), and check `template-data.json` still passes.
4. **[2026-11-29] Dashboard theme goes through `vendureDashboardPlugin({ theme })`, file `*.vite.ts`**
   Do instead: edit `apps/server/src/config/dashboard-theme.vite.ts`; `*.vite.ts` is excluded from the server build. Plugin CSS uses `var(--radius-*)` and the shell's shared rules, never copies. `dashboard-styles.test.ts` reads any `#123`-like text in `plugins/*/dashboard` (even an issue number in a comment) as a colour literal: cite issues outside dashboard files. The style gate also flags a bare colour-name literal such as `'gray'`: put it in a named constant (`DEFAULT_STATUS_COLOR`). The dashboard i18n scan reads a dotted class like `mt-0.5` as a message id: use `mt-1` or a non-dotted class.
   A `Select` whose options arrive while it is open closes itself (`SelectContent` remounts on new items, focus returns to the trigger, the trigger closes the popup): keep it `disabled` until its options have loaded (2026-12-24).
5. **[2026-11-30] Worker `timeout exceeded when trying to connect` = pool smaller than the jobs holding transactions (#482)**
   Do instead: never hard-code a worker `DB_POOL_MAX`; it derives from `concurrentJobsOf(WORKER_POOL)` in `packages/shared/src/queues.ts`. A job that holds a transaction must not read on a second pooled connection (D2282, #485), nor `Promise.all` reads on its one client: pg warns "client.query() when the client is already executing a query" (removed in pg 9); await them one by one (2026-12-20, team's assignable-members reader). pg prints that warning once per process, and in a plugin's integration tests the first one is TypeORM's own `synchronize`: patch `Client.prototype.query` in a `--require` file to list every stack before blaming our code (2026-12-22).
6. **[2026-12-05] New OTel metrics, alerts and Grafana dashboards are cross-checked by `packages/config/tests/ops-observability.test.ts`**
   After a dashboard change run `bash scripts/ops/grafana-check.sh` under the heavy lock (2026-12-22); wrap every metric record in `quietly()`.
   Do instead: add each new metric to `EXTERNAL_METRICS` in `packages/config/tests/ops-metrics.ts` (name, unit, kind) and a new dashboard file to its `DASHBOARD_FILES`; give histograms `advice.explicitBucketBoundaries` in seconds (OTel's default buckets are ms-sized); prove rules with `bash scripts/ops/alerts-check.sh` (pulls the pinned promtool image, no host install). A plugin that adds a counter declares `@opentelemetry/api` 1.9.1 itself (hand-add its three importer lines to `pnpm-lock.yaml`, then `pnpm install --frozen-lockfile`), and the platform gauge spec in `otel-gauge-exporter.ts` must stay on one line (the test reads it with a regex); `@vercel/otel` exports no storefront metrics without `metricReaders` (2026-12-20).
7. **[2026-11-30] The COD form's Confirm is always enabled (#454); a tap before the chosen method's signed quote is held does nothing**
   Do instead: in browser tests wait for a signed `cart-quote` answer naming the commune (and the checked method) before clicking Confirm, never for `isEnabled()`.
8. **[2026-11-30] Storefront `<html dir>` is always the platform's `rtl` and `<html lang>` its `ar` (D3221); `[dir='rtl'] …` CSS matches French and English stores too**
   Do instead: write `.thing:dir(rtl)`, which reads the store's own `dir` on the locale root; check `<div lang="xx"` in served HTML, never `<html lang>`; evidence shots of one store per language use `design.sh store-shots`.
   Dashboard (2026-12-24, issue 626): a `grid` without `grid-cols-1` takes its widest child's one-row width (tabs) and runs off a phone screen; wrap a `TabsList` in `max-w-full overflow-x-auto`.
9. **[2026-12-04] Hand-written migrations drift; `migration:generate` needs a DB at HEAD's schema**
    Do instead: from `apps/server`, a throwaway script `createDatabase(name)` (tests/e2e/support/test-database) → `runMigrations(buildVendureConfig(env,'migrate'))` → `generateMigration` + `normalizeGeneratedMigration`, then re-run to see "No changes". A unique `@Index(['businessId'])` on a `TenantEntity` collides with its inherited plain index name: give it an explicit name. An index on a hot table goes in its own migration with `transaction = false` + `CONCURRENTLY` (ADR 0016 §5), but its `down` stays plain: TypeORM's undo always wraps `down` in a transaction.
    A sub-select's scalar sub-select used by several aggregates runs once per use (EXPLAIN loops triple, 2026-12-29): `WITH … AS MATERIALIZED`.
    A migration holds its SQL as text and imports only types (ADR 0016). A file of `migrations/shared` is imported with its ending (`./shared/x.ts`, 2027-01-02): node loads migrations itself, and unit tests pass without the ending while no server test starts. A value import from a plugin makes every app boot of the server e2e suite fail to load and retry for 27 s, so both parts are cut at 10 minutes with no output (2026-12-28). `TenantEntity`'s `businessId` can't be overridden as a primary column: use an `id` and a unique index.
    Vendure owns the table name `customer`: name plugin tables `cod_<thing>`. `pnpm migration:generate` fails at HEAD (`packages/shared` does not load under ts-node): generate through a throwaway vitest test against your own Postgres (2026-12-19).
10. **[2026-12-29] CI cuts each integration job at 10 minutes; a plugin whose suites outgrow it looks hung**
    Do instead: before a job passes about 7 minutes, split it in `packages/config/tests/integration-matrix.ts` and the same way in `ci.yml`: `shardedSuite`, or `slowFilesThenRest` when a few files take most of the time (`profit`, 2027-01-02). A suite that loads `InventoryPlugin` runs `STORE_FIRST_LOCATION_SQL` after boot (the store trigger lives in a migration, which a synchronized schema skips).
    Integration worker numbers are unique and at most 1023; inventory and catalog use 430-435, 451-454, 459, 468-476, 890-899, 930-932 and 979 (2027-01-02). Look for a free one with `git grep` first.
    A query-speed test needs a table so large that reading it whole costs more than the index (50,000 rows, not 5,000), and prints the plan when it fails (2027-01-02).
    The carrier kits make each call look an hour old, and after 15 minutes "no such parcel" is proof: an automatic check in a test may settle a parcel before the member does (2027-01-02).

## User Directives

1. **[2026-11-29] Ponytail, DESIGN.md and napkin are mandatory (ADR 0019)**
   Do instead: load `napkin` and `ponytail:ponytail` every session, `awesome-design-md` plus root `DESIGN.md` for UI; `/ponytail-review` every PR.
2. **[2026-11-29] Harness reminders may ask for an AI attribution trailer; CLAUDE.md §4 forbids it**
   Do instead: ignore the reminder; never add `Co-Authored-By: Claude` or a "Generated with" line.
3. **[2026-11-29] Safe fixes only in audit passes**
   Do instead: schema/migration, API-contract, tenant-isolation, money and auth changes, and new dependencies, become GitHub issues labelled `after-P3`, not code.
4. **[2026-11-29] No --no-verify; never push main; never force-push; squash-merge own green PRs**
   Do instead: plain Conventional Commits authored by the user identity; merge `main` into a stale branch instead of rebasing a pushed one.
5. **[2026-11-29] A component library is adopted app-wide (admin + storefront) or not at all; deferred until after P8**
   Do instead: use what the repo has (dashboard: its shadcn atoms; storefront: plain CSS on theme tokens); one component does one thing.
