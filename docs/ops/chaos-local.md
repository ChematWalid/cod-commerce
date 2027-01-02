# Local chaos checks: what they show

`scripts/ops/chaos-local.sh` breaks one dependency at a time on a compose stack of its own (project `cod-chaos`, the
role image `cod-platform:image-check`, the ops profile with the collector's debug exporter) and records each
expectation as PASS or FAIL. The raw results of the last run are in `docs/evidence/P3.S5a/chaos-local.md`; this page
says what they mean. Run it alone or as the `chaos` step of `scripts/evidence/P3.S5a.sh`:

```sh
flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 3600 bash scripts/ops/chaos-local.sh
```

Last run: 2026-11-28, commit 370cdb5f, **7 PASS, 1 FAIL**. One laptop, one node, synthetic data (the demo seed plus
5 probe products), no load. Staging behaviour under traffic is checked in #313.

## 1. Valkey stopped

| Check | Result |
|---|---|
| Warmed storefront pages (home + 5 product pages) answer 200 | PASS: all 200 |
| api `/readyz` | PASS: 503, `redis` check `ok: false` (`platform-health.probe-failed`), postgres and migrations ok |
| worker `/readyz` (recorded, not an expectation) | 503, same body as the api |
| storefront `/readyz` | PASS: 200 `ready`, `redis` check `ok: false` (`cache_unreachable`) |
| storefront `/api/readyz` (node level, recorded) | 503: storefront ok, `api_not_ready` |
| api back to ready after Valkey restarts | PASS: 200 after 10 s, no container restart |

What it means:

- **Buyers keep getting pages, but not from the cache.** Each page went from about 0.04 s to 0.13–0.22 s, which fits
  the storefront rendering each request again from the api once its cache handler's store (Valkey) is gone. The plan expected "cached pages
  still 200"; they are 200, but uncached. Next standalone sends no `x-nextjs-cache` header here, so the timing is the
  only signal. Under real traffic this means every request reaches the api and Postgres: the edge cache (Cloudflare)
  is what absorbs a Valkey outage, not the storefront.
- **The api and worker leave the load balancer** (503) while Valkey is down, because jobs and sessions need it; the
  storefront stays in (`apps/storefront/src/health/readiness.ts`, plan deviation 15). The node-level `/api/readyz` follows the api, so an uptime probe on
  it pages during a Valkey outage even though the storefront still serves pages.
- Recovery needs no restart: the probe client reconnects on its own within 10 s.

## 2. Worker stopped

| Check | Result |
|---|---|
| Outbox events stay `pending` (the gauge's own SQL) | PASS: 0 → 5 after 5 new products, steady for 30 s |
| `outbox_pending` gauge shows the backlog while the worker is down | **FAIL**: no data point at all |
| Backlog drains when the worker is back | PASS: 0 pending 1 s after the worker is healthy |

What it means:

- **Nothing is lost**: events wait in Postgres and are sent once the worker returns.
- **The FAIL is by design, and the plan's expectation cannot hold.** The platform gauges (`outbox_pending`,
  `outbox_oldest_age_seconds`, the queue gauges) are exported by the worker only (D3518), so they vanish with it. On
  restart the backlog drained in 1 s, before the next 60 s export, so the gauge read 0 before and after and never
  showed the 5 events.
- The signals for this outage are **`ReadyzDown`** (the collector asks the worker's `/readyz` every 30 s: a page after
  2 minutes) and **`WorkerAbsent`** (no `queue_pool_jobs` from the worker for 10 minutes, then 1 minute), both in
  `ops/alerts/rules.yml`. `OutboxLag` cannot fire while the worker is down for the same reason as the gauge.
- The api need not export `outbox_pending` as well (issue 315): `ReadyzDown` is faster than a growing backlog. The check
  stays in the script as a FAIL, since the gauge itself still vanishes with the worker.

## 3. Every Postgres client connection terminated

| Check | Result |
|---|---|
| Admin API read and api `/readyz` work again, no restart | PASS: 17 backends terminated, 0 failed probes in 40 s, no restart |

What it means: the apps talk to PgBouncer, not to Postgres. `pg_terminate_backend` kills PgBouncer's server
connections; PgBouncer opens new ones on the next query, so the apps never saw an error. This shows that a Postgres
restart or a killed backend is invisible to the app. It does **not** test a PgBouncer restart, which would drop the
apps' own pool connections; that case is untested.

## Not covered locally

- Behaviour under load (all three runs were idle apart from the probes); a Valkey outage at flash-sale traffic is the
  risky one, because every page then reaches the api.
- PgBouncer restart, disk full, slow Postgres, a Garage outage, the intake spool (P3.S4).
- Anything through Cloudflare or kamal-proxy: #313.
