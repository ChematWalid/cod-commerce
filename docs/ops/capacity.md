# Capacity: database connections and memory per role

Owner: P3.S5a (#270 items 10 and 12). Numbers come from `packages/shared/src/queues.ts` and the compose file;
`packages/config/tests/pool-capacity.test.ts` recomputes them and fails when the compose worker pool falls short.
P3.S5b replaces the memory column with RSS measured on the staging node (`docker stats --no-stream`).

## How many jobs a worker runs at once

A pool is one BullMQ queue. Vendure's BullMQ strategy starts one BullMQ worker per **distinct concurrency value** of the
pool, and **each of them takes jobs of every queue in it** (`bullmq-job-queue-strategy.js`: "any worker can process any
job type"). So a pool runs at most the sum of its distinct concurrency values at once, and a queue's own number is no
limit: one queue may fill its whole pool. Only a pool of its own caps a queue and keeps it from holding up others.

| Pool | Jobs at once | Distinct concurrencies (queues) |
|---|---|---|
| critical | 18 | 10 (inbound-webhooks, outbox-relay, order-effects, notifications), 5 (storefront-revalidate, auth-email), 3 (domains, the three stock Vendure queues) |
| dispatch | 6 | 6 (dispatch) |
| bulk | 21 | 10 (capi, outbound-webhooks), 5 (integrations, carrier-polling), 3 (ai, catalog-effects), 2 (analytics, imports-exports), 1 (asset-derivatives, platform-maintenance, catalog-reconcile, storefront-projection) |
| documents | 4 | 4 (documents) |

At Launch one worker runs every pool (`WORKER_POOL=all`): **49 jobs at once**. A `critical` worker runs critical and
dispatch (24), a `bulk` one bulk and documents (25).

Queues whose jobs wait minutes for someone else have a pool of their own (D5527): `dispatch` (a carrier call may take
30 s) and `documents` (100 carrier labels take minutes of the carrier's rate). `carrier-polling` still shares bulk (#684).

## Pool sizes

A running job holds at most one connection while it is in a transaction (#260, D2282). Some jobs also read on a
second, short-lived connection while they hold it (the storefront projection, D3540); that is safe only while the
pool has more connections than jobs can hold at once, which is why the pool follows the queue concurrency (#482).
The catalog export reads 25 products at once outside a transaction (`EXPORT_READ_BATCH`, #270 item 10), a burst of
25 more connections.

| Role | `DB_POOL_MAX` | Why |
|---|---|---|
| api | 10 (`API_DB_POOL_MAX`) | requests are short; Vendure's default per process |
| worker | 76 (`WORKER_DB_POOL_MAX`) | 49 jobs + 25 for one export burst + 2 (scheduler task, readiness probe) |
| migrate | 2 | one migration run, one advisory lock |
| storefront | — | no database: it reads through the api |

Without `DB_POOL_MAX` the worker derives the same size from the queue registry and its `WORKER_POOL`
(`concurrentJobsOf` + `WORKER_EXTRA_DB_CONNECTIONS` in `packages/shared/src/queues.ts`): 76 for `all`, 51 for
`critical`, 52 for `bulk`. A smaller pool makes jobs wait for a connection until pg-pool's 5 s connect timeout, which
failed catalog imports while a sibling store's projection work ran (#482).

Two exports at once (the `imports-exports` worker runs 2) would ask for 50 burst connections; the second burst waits
in the `pg` pool, which is safe because those reads hold no transaction. Raising the pool to cover it is not worth
the extra PgBouncer clients.

## PgBouncer and Postgres

Every pooled connection is a PgBouncer **client**; PgBouncer multiplexes them (transaction mode) onto its
**server** connections to Postgres.

| Setting | Value | Check |
|---|---|---|
| `MAX_CLIENT_CONN` | 500 | api 10 + worker 76 = 86 clients per node, twice that (172) while a deploy runs the old and the new containers side by side; the storefront has none |
| `DEFAULT_POOL_SIZE` (`PGBOUNCER_DEFAULT_POOL_SIZE`) | 20 | server connections per database and user; transactions above 20 wait in PgBouncer, not in Postgres |
| Postgres `max_connections` | 100 (image default) | 20 from PgBouncer + direct connections (`DATABASE_URL_DIRECT`: migrations, LISTEN), the collector's 1, backups |

**The sum during a deploy.** The worker's 76 connections end at PgBouncer, so their number never reaches Postgres:
PgBouncer 20 + migrate 2 (direct) + collector 1 + backups and an operator's `psql`, about 5 = **28 of 100**, with two
workers and two apis as with one. More clients only wait longer for one of the 20.

Raise `DEFAULT_POOL_SIZE` to 30 when `SHOW POOLS` shows `cl_waiting > 0` for minutes at a time, or when the
"DB pool waiting" panel (ADR 0015 golden signals) stays above 0 outside an export. Keep
`DEFAULT_POOL_SIZE + direct connections` below `max_connections` minus 10 for maintenance.

## Memory per container (Launch node budget)

Limits follow `docs/architecture/infrastructure.md` §1.1 "Launch node budget" and are set in `docker-compose.yml`
(`mem_limit`, `NODE_OPTIONS=--max-old-space-size`). The heap flag stays about 25 % below the limit so the process
is killed by its own heap limit, with a stack trace, before the kernel's OOM killer.

| Container | `mem_limit` | Heap flag | Measured RSS |
|---|---|---|---|
| api | 1000m | `--max-old-space-size=768` | P3.S5a image check (`scripts/ops/image-check.sh`), then staging |
| worker | 1000m (`cpus: 1.0`) | `--max-old-space-size=768` | idem |
| ↳ label reader | in the worker's | `--max-old-space-size=128` | one process at a time, while a label job joins carriers' PDFs, seconds as a rule and at most 6 minutes: ≤ ~350 MB with its files; the kernel ends it before the worker |
| storefront | 700m | `--max-old-space-size=512` | idem |
| otel-collector | 150m | `memory_limiter` 120 MiB, spike 25 MiB | idem |

### Label jobs in the worker's 1000 MB

The `documents` pool runs four jobs at once, one per business. Each waits for the carriers with the labels it has so
far; one at a time joins them. The worst case, every file at its limit (`plugins/tracking/domain/constants.ts`):

| Part | MB |
|---|---|
| Worker, idle (P3.S5a, `docs/evidence/P3.S5a/image-check.md`) | 207 |
| Four jobs' fetched labels, 4 × 24 MiB | 101 |
| Three finished PDFs being stored, 3 × 34 MiB | 107 |
| The fourth PDF arriving from the label reader: its parts and the whole, 2 × 34 MiB | 71 |
| The copy sent to the label reader, 24 MiB | 25 |
| The label reader: 128 MB heap, Node itself and its buffers | ≤ 350 |
| **Together** | **861**, which leaves 139 for the other jobs |

Ordinary labels (100 of 150 KB) come to about 500 MB. The idle figure is from before P4 and P5: measure it again on
staging, and give `documents` fewer slots if it passes 300.

## pg_stat_statements

Loaded on every environment (`shared_preload_libraries`, compose `postgres` command). A new volume creates the
extension from the init script; an existing database needs it once:

```sh
scripts/ops/slow-queries.sh --ensure   # CREATE EXTENSION IF NOT EXISTS pg_stat_statements
scripts/ops/slow-queries.sh            # the 20 statements with the most total time
```
