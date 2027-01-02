# Operations runbook (staging, one node)

For the single staging node of `docs/architecture/infrastructure.md` §1.1: Kamal runs the app roles (api, worker,
storefront) of the one image; compose runs the data tier (project `cod`: Postgres 17, PgBouncer, Valkey, Garage, and
the collector under the `ops` profile); Cloudflare is in front; OpenTofu owns the edge. Every tool runs through
`scripts/ops/tool.sh` (pinned images, D3503). Production adds hosts but keeps these procedures.

Rules that hold for every procedure:

- Secrets are referred to by name; values live in the password manager, the `staging` GitHub environment and the
  Ansible Vault. Never echo one, never `set -x`, never paste one into a ticket.
- Keep a second SSH session open whenever sshd, the firewall or Docker is touched.
- Write what you did, when, and the outcome in the incident or change log.
- What is still missing before any of this runs for real: `docs/ops/needs-you.md`, worked through in #313 after P3
  (D3524).

| Situation | Section |
|---|---|
| Ship a version | [Deploy](#deploy) |
| A deploy broke something | [Rollback](#rollback) |
| A migration must run or failed | [Migrations](#migrations) |
| The server is gone or compromised | [Rebuild the server](#rebuild-the-server), then [Restore into a fresh VPS](#restore-into-a-fresh-vps) |
| Data must go back to a point in time | [Restore into a fresh VPS](#restore-into-a-fresh-vps) |
| Postgres major upgrade | [Postgres upgrade](#postgres-upgrade) |
| Object storage keys or lifecycle | [Garage](#garage) |
| Cloudflare is down or misbehaving | [Cloudflare DNS-only fallback](#cloudflare-dns-only-fallback) |
| A secret leaked or is due | [Secret rotation](#secret-rotation) |
| Valkey, worker or database trouble | [Known failure behaviour](#known-failure-behaviour) |
| An `OrderReadModelDrift`, `OrderCheckStalled`, `OrderCheckNeverRan`, `PackUnitsMismatch`, `OrderEditRefusalSpike`, `DashboardOrderRefusalSpike` or `PreConfirmCheckFailing` alert | [Order operations](#order-operations) |
| A `Spam*` alert | [Spam protection](#spam-protection) |
| `OrderExportFailures`, `OrderListSlow` | [Orders list and exports](#orders-list-and-exports) |
| `DistributionReclaimStalled`, `DistributionReclaimFailing`, `DistributionFlaggedRising` | [Order distribution](#order-distribution) |
| A `Customers*` alert | [Customers](#customers) |
| `QuoteToken*`, `UnresolvedDeliveryHigh` | [Quoting alerts](#quoting-alerts) |
| `ApiServerErrorRate`, `ReadyzDown`, `IntakeSpoolNonEmpty`, `OutboxLag`, `WebhookBacklog`, `Queue*`, `FailedJobsGrowth`, `SchedulerStalled`, `WorkerAbsent`, `Valkey*`, `VisitorWritesShed`, `Postgres*` | [Platform alerts of P3](#platform-alerts-of-p3) |
| `CatalogImportFailing`, `CollectionsVersionCheckFailing` | [Catalog](#catalog) |
| `IntakeDeadLetterNonEmpty`, `IntakeSpoolReplayStalled`, `IntakeQuoteMismatchRatio`, `IntakeRefusedSpike`, `IntakeLatencySlow`, `CartQuoteLatencySlow` | [Intake alerts](#intake-alerts) |
| `OutboxDeliveriesParked`, `JobFailureRatioHigh`, `BreakerOpenLong`, `SemaphoreSaturated`, `SchedulerTaskFailingRepeatedly`, `OutboxDeliveryLagHigh`, `OutboxConsumerFailingRatio`, `OutboxEventsFailing`, `JobsGivenUp`, `CheckoutClientFailures`, `StorefrontRevalidateFailing`, `ProjectionLagHigh`, `StorefrontServerErrorRate`, `PartitionMaintenanceStalled`, `RetentionPurgeStalled`, `KekRotationStalled`, `TenantSecretsUnreadable`, `KekRewrapFailing`, `CollectionsReconcileStalled`, `VisitorFlushStalled`, `StorefrontStoreRefusalsHigh` | [Platform alerts](#platform-alerts) |
| `ParcelTakeoverFaulted`, `ParcelInDoubtLong`, `ParcelNotAdopted`, `CarrierTasksStalled`, `CarrierAuthRefused` | [Carriers and dispatch](#carriers-and-dispatch) |
| `ParcelLabelsFailing`, `ParcelOrderNotReopened`, `ParcelEndBackfillStalled`, `ParcelEndBackfillNeverRan` | [Tracking](#tracking) |
| `ReturnOpenFailing` | [Returns and exchanges](#returns-and-exchanges) |
| `ReturnStockFailing` | [Returns and exchanges](#returns-and-exchanges) |
| `StockEventsFailing` | [Stock](#stock) |
| `FinanceEventsFailing` | [Finance](#finance) |
| `InventoryHoldMismatch`, `InventoryHoldCheckStalled`, `InventoryHoldCheckNeverRan` | [Stock counts differ](#stock-counts-differ) |
| `FinanceExpensesFailing`, `FinanceExpensesStalled`, `FinanceExpensesNeverRan` | [Costs that fall due](#costs-that-fall-due) |
| `ProfitReportSlow` | [Profit report](#profit-report) |
| Vendure's admin refuses an order, payment or stock change | [Vendure's own order and stock operations](#vendures-own-order-and-stock-operations) |
| Image vulnerabilities | `docs/ops/image-vulns.md` |

## Deploy

Normal path: a push to `main` (or a `phase/*` branch) → CI green → `image.yml` builds, scans and pushes
`ghcr.io/<owner>/platform:<sha>` and records it → `deploy-staging.yml` runs `scripts/ops/deploy-staging.sh`
(D3521, D3523). `workflow_run` fires only from the default branch; before P3 reaches `main`, and whenever you need a
specific version, dispatch **deploy-staging** with `version=<40-hex sha>` (the image must already be in GHCR).

What the script does: records the running version → `kamal deploy -d staging --skip-push --version=<sha>` (the
pre-deploy hook runs `migrate` once; a failed migration stops the deploy before any new container starts) → smoke
(`/api/readyz` + k6 `smoke.js` through an SSH tunnel to kamal-proxy) → warm-up (`scripts/ops/warm-up.sh`) → on any
failure, `kamal rollback` to the recorded version.

Before every deploy of a deployed destination (staging, production): the storefront runs with
`STOREFRONT_TRUST_EDGE_IP=true` and the origin locked to Cloudflare's ranges (`COD-EDGE` chain, D3514), and
`STOREFRONT_ALLOW_UNTRUSTED_EDGE_IP` is unset or false. With trust off, every buyer of a store shares one quote bucket
and one client can disable checkout for the whole store (#323); the storefront refuses to boot that way unless the
override is set, which only the [DNS-only fallback](#cloudflare-dns-only-fallback) may do.

Check afterwards: the "Is buying working?" dashboard, `httpcheck_status` for the three roles, and Sentry for new
issues. A deploy that changes `config/deploy*.yml` proxy settings needs `kamal proxy reboot` (it drops in-flight
connections; do it in a quiet hour).

## Rollback

```sh
scripts/ops/tool.sh kamal app version -d staging --primary   # the running version
scripts/ops/tool.sh kamal rollback -d staging <previous-sha>
```

Migrations are expand/contract (ADR 0013), so the previous version runs on the newer schema; the hook runs again and
finds nothing to apply. A contract migration (dropping a column) is shipped only after every version that read the
column is gone; never roll back across one. If the image for `<previous-sha>` is no longer in GHCR, dispatch
`image.yml` for that SHA first.

## Migrations

- They run in the pre-deploy hook only:
  `kamal app exec --primary --roles=api --version=<sha> 'env ROLE=migrate sh /app/scripts/docker-entrypoint.sh'`.
  `--roles=api` keeps it to one container.
- A failed hook leaves the old version serving. Read the hook output in the workflow log (it never prints env), fix
  forward, deploy again. Never edit the `migrations` table by hand.
- A long data migration goes in a worker job, not in a schema migration (deploys wait on the hook).
- While a deploy rolls out, both versions run on the same data and queues ([ADR 0016 §5](../adr/0016-data-lifecycle-outbox-partitioning.md)):
  - **A new event field or value takes two releases:** first one whose workers accept it, then one that sends it.
  - **A new table or column:** first the release that adds and writes it, then the backfill, by a worker after the
    rollout (the old version may have written rows without it meanwhile), and last the release that reads it.
- `pg_stat_statements` must exist for the slow-query report: `scripts/ops/slow-queries.sh --ensure` (idempotent).

## Rebuild the server

1. Order a fresh Debian 12 VPS at the same provider; compare its host key with the provider console; update
   `STAGING_HOST`, `STAGING_SSH_KNOWN_HOSTS` and `inventory/staging.yml`.
2. Run the Ansible baseline (`infra/ansible/README.md` "First run"): users, sshd, Docker, firewall (`COD-EDGE` chain,
   80/443 from Cloudflare only), swap, data tier. Afterwards `iptables -S DOCKER-USER` shows the jump to `COD-EDGE`.
3. Update the origin IP in `infra/envs/staging/terraform.tfvars`, `tofu plan` (only the DNS records change), apply.
4. Restore the data (next section) or, for an empty staging, let the first deploy migrate.
5. One-time kamal-proxy aliases (`deploy/README.md`), then dispatch **deploy-staging** with the last good SHA
   (`kamal setup` on a host Kamal has never seen).
6. Garage keys and lifecycle (see [Garage](#garage)); pgBackRest `stanza-create` and a full backup.

## Restore into a fresh VPS

Backups: pgBackRest with WAL archiving to repo1 at the second Algerian provider (encrypted) and repo2 on the node, plus
a nightly gpg-encrypted logical dump to the second provider (D3507, D3520). The procedure is the one
`scripts/ops/restore-test.sh` runs every month on synthetic data; the real drill runs on an Algerian host, never on a
GitHub runner.

1. Rebuild the server up to the data tier (above, steps 1–2), with the node's `pgbackrest.conf` (repo1 credentials
   from the vault in the postgres service's environment). Do **not** start the app roles.
2. Stop Postgres and replace its data volume with an empty one:
   `docker compose stop postgres && docker volume rm cod_pgdata`.
3. Restore, archiving off so the restored server never pushes a new timeline into the repository:
   ```sh
   # latest:
   docker compose run --rm --no-deps -u postgres --entrypoint pgbackrest postgres \
     --stanza=cod --archive-mode=off --type=default restore
   # to a point in time (UTC):
   docker compose run --rm --no-deps -u postgres --entrypoint pgbackrest postgres \
     --stanza=cod --archive-mode=off --type=time "--target=2026-11-27 10:15:00+00" --target-action=promote restore
   ```
4. Start Postgres and wait for recovery to finish (`pg_is_in_recovery()` = false). Check row counts of a few business
   tables against what you expect.
5. **Clear Valkey before any app role starts.** It still holds cache entries and queued jobs for rows that no longer
   exist after T: with the app roles stopped, `docker compose exec valkey valkey-cli FLUSHALL`. Queued work is rebuilt
   from the restored outbox by the sweeper and the job reconciler; the storefront cache refills.
6. Start the app roles (dispatch **deploy-staging** with the version that matches the schema at T, or the current one
   if no contract migration happened since T). Check `/readyz` of each role, then one store page.
7. **Turn archiving back on and take a fresh full backup on the new timeline** (`PGBACKREST_ENABLED=true`, restart
   postgres, `pgbackrest --stanza=cod check`, `pgbackrest --stanza=cod --type=full backup`). Until then the restored
   database has no point-in-time coverage.
8. If pgBackRest itself is unusable, restore the newest nightly dump instead: fetch it from the dump bucket, decrypt it
   on a machine that holds the private gpg key (never the node), `pg_restore --clean --if-exists` into the empty
   database, then steps 5–7. Data after the dump's time is lost.

## Postgres upgrade

Minor (17.x → 17.y): bump the image pin in `docker-compose.yml` and `deploy/postgres/Dockerfile` (and the pgBackRest
package if needed), rerun Ansible's data tier; the restart is a few seconds of `/readyz` 503 that kamal-proxy and the
storefront ride out.

Major (17 → 18), planned with a maintenance window:

1. Full pgBackRest backup and a nightly dump; check both (`pgbackrest info`).
2. Rehearse on a copy: restore the backup into a scratch volume on another host with the new image, run
   `pg_upgrade --link` (or dump/restore, simple at this size), run the api against it (`/readyz`), run
   `scripts/ops/restore-test.sh` with the new image.
3. In the window: stop the app roles (`kamal app stop -d staging`), upgrade the data volume the way you rehearsed,
   update the compose pins, start Postgres, `ANALYZE`, `CREATE EXTENSION IF NOT EXISTS pg_stat_statements`.
4. pgBackRest needs a new stanza version: `pgbackrest --stanza=cod stanza-upgrade`, then a full backup.
5. Start the app roles (`kamal app boot -d staging`), check `/readyz` and a store page.

## Garage

- Keys are per bucket and per role, never shared with backups, made by hand on the node:
  `docker compose exec garage /garage key create <role>-staging` and
  `docker compose exec garage /garage bucket allow --read --write <bucket> --key <role>-staging`. The key values go
  straight into `S3_ACCESS_KEY` / `S3_SECRET_KEY` (GitHub environment) and the vault; never into a file in the repo.
- Lifecycle (once per bucket, or after changing the days): `scripts/ops/garage-lifecycle.sh`
  (`uploads/` 7 days, `exports/` 30, aborted multipart 1 day, D3520); check with
  `scripts/ops/garage-lifecycle-check.sh`.
- Garage has no object lock or versioning: deleted objects are gone. Backups therefore never live in Garage.
- Disk: Garage data sits on the node's disk next to Postgres; watch the "Data tier" dashboard's disk panel (node
  exporter, P3.S5b).

## Cloudflare DNS-only fallback

When Cloudflare's proxy is down or a rule blocks real buyers and cannot be fixed quickly:

1. First try the narrow fix: disable the one rule in the dashboard (WAF custom rule, rate limit or cache rule), then
   put the same change in `infra/modules/cloudflare` so the next `tofu apply` does not undo it.
2. If the proxy itself is the problem: switch the store records to **DNS only** (grey cloud). Consequences, all
   accepted for the duration only:
   - the origin is exposed: the `COD-EDGE` chain drops non-Cloudflare traffic, so first allow 80/443 from anywhere
     (`firewall_edge_ranges` override and rerun the firewall role with `--tags firewall`), and set
     `STOREFRONT_TRUST_EDGE_IP=false` together with `STOREFRONT_ALLOW_UNTRUSTED_EDGE_IP=true` with a deploy (the
     storefront refuses to boot a deployed `APP_ENV` with trust off otherwise, #323), or anyone can forge
     `CF-Connecting-IP` (D3226 d). Meanwhile every buyer of a store shares one quote bucket;
   - kamal-proxy serves the **Origin CA** certificate, which browsers do not trust: buyers see a certificate error.
     A DNS-only fallback is therefore only usable with a publicly trusted certificate on kamal-proxy (Let's Encrypt via
     kamal-proxy's `ssl: true` for the hosts concerned), prepared in advance in P3.S5b;
   - no edge cache, WAF or rate limit: the origin takes the full load.
3. Switch back as soon as Cloudflare recovers, in reverse order: proxy on, firewall lockdown, `STOREFRONT_TRUST_EDGE_IP=true` with the override removed.

## Secret rotation

Generate every new value on your machine (formats in `.env.example`); rotate on a schedule (yearly) and at once on a
leak. After a leak: revoke first, then investigate.

| Secret | How |
|---|---|
| `INTERNAL_HMAC_KEYS`, `QUOTE_HMAC_KEYS`, `TENANT_SECRET_KEKS` (key rings with an active kid) | Add the new `kN:value` to the ring, deploy; switch `*_ACTIVE_KID` to `kN`, deploy; once nothing signs or decrypts with the old key (quote TTL passed; tenant secrets re-wrapped), remove it and deploy. |
| `COOKIE_SECRET`, `AUTH_TOKEN_SECRET` | Replace and deploy. Every session is signed out. |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | Replace and deploy; open pages with an old action id must reload. |
| `SUPERADMIN_PASSWORD` | Change it in the dashboard, then the secret (the seed reads it only on first boot). |
| Postgres password | `ALTER ROLE`, then the vault, `DATABASE_URL`, `DATABASE_URL_DIRECT`, PgBouncer's userlist (Ansible data tier), deploy. |
| Garage keys (`S3_ACCESS_KEY` / `S3_SECRET_KEY`) | New key, allow it on the bucket, update the secrets, deploy, then `garage key delete` the old one. |
| `CLOUDFLARE_API_TOKEN` (purge), OpenTofu token, R2 tokens | Roll the token in Cloudflare (same scopes), update the GitHub secret or your local env. |
| `KAMAL_REGISTRY_PASSWORD` | New classic PAT (`read:packages`), update the secret, revoke the old one. |
| `STAGING_SSH_PRIVATE_KEY` (deploy key) | New pair, add the public key with Ansible, update the secret, remove the old public key with Ansible. |
| `ORIGIN_CA_*` | New certificate with OpenTofu (`-replace` on the certificate), update both secrets, `kamal proxy reboot`. |
| pgBackRest cipher pass | Cannot change on an existing repository: create a new stanza/repository with the new pass, take a full backup, keep the old repository until its retention ends. |
| gpg dump key | New key pair offline, import the public key, update `DUMP_GPG_RECIPIENT`; keep the old private key while old dumps are retained. |

### Lost key-encryption key

Only when a key of `TENANT_SECRET_KEKS` is gone for good: every vault and backup checked. A key that is merely missing
from the configuration comes back by restoring it, and deleting first would lose the secrets for nothing.

1. Make sure a new key is in the ring and is the active kid, and the lost kid is not ([Secret rotation](#secret-rotation)).
2. Take a database backup.
3. In `psql`, check that you have the right kid, and save who is affected (the deletes remove that list):

```postgresql
SELECT kid, count(*) FROM tenant_data_key GROUP BY kid;
SELECT DISTINCT s."businessId", s.provider, s.ref FROM tenant_secret s
  JOIN tenant_data_key k ON k.id = s."dataKeyId" WHERE k.kid = 'LOST_KID';
```

4. Type `BEGIN;`, then the two statements with `LOST_KID` replaced by the lost kid:

```sql
DELETE FROM tenant_secret WHERE "dataKeyId" IN (SELECT id FROM tenant_data_key WHERE kid = 'LOST_KID');
DELETE FROM tenant_data_key WHERE kid = 'LOST_KID';
```

5. `COMMIT;` only if the row counts match step 3, else `ROLLBACK;`.
6. Tell the merchants on the list to enter their carrier and ad credentials again: their integrations fail until then,
   and `TenantSecretsUnreadable` no longer fires for them.

## Known failure behaviour

Measured locally by `scripts/ops/chaos-local.sh` (results and caveats: `docs/ops/chaos-local.md`). Short form:

- **Valkey down**: the api and worker answer `/readyz` 503 with the `redis` check failed, and leave the load balancer;
  the node-level `/api/readyz` follows the api, so the uptime probe pages. The storefront stays ready (its `redis`
  check reports `cache_unreachable`) and keeps answering 200, but renders every page again (about 4× slower locally):
  under traffic the load falls on the api and Postgres, so check the edge cache is absorbing it. Start Valkey; the api
  is ready again within about 10 s, without a restart.
- **Worker down**: nothing is lost (outbox events stay `pending` in Postgres), but nothing downstream runs: no
  projection updates, no revalidation, no notifications. The `outbox_pending` and queue gauges come from the worker
  itself, so they disappear with it and `OutboxLag` cannot fire: the signals are `ReadyzDown` (the worker's `/readyz`, after
  2 minutes) and `WorkerAbsent` (about 11 minutes).
  Start it; the backlog drains within seconds.
- **Postgres connections lost** (restart, `pg_terminate_backend`): PgBouncer reconnects to Postgres on the next query;
  locally the apps saw no failed request. A **PgBouncer** restart drops the apps' own pool connections and is not
  tested: expect a few failed requests until the pools reconnect.
- **Postgres full disk / archiving failing**: WAL piles up in `pg_wal`. Check `pgbackrest check` and
  `pg_stat_archiver`; fix the repository credentials or space, never delete WAL by hand.
- **Kernel security updates** install unattended but need a reboot: plan it (a few minutes of downtime on one node),
  `sudo reboot`, then check `cod-edge-firewall.service`, `docker compose ps` in `/opt/cod` and each role's `/readyz`.
- **Data tier won't start** (the Ansible task hides output with `no_log`): run `docker compose up` by hand in
  `/opt/cod` as root to see the error, without printing `.env`.

## Platform alerts of P3

Rules of the `cod-buying`, `cod-pipeline` and `cod-data-tier` groups of `ops/alerts/rules.yml`; the dashboards are
"Is buying working?", "Queues" and "Data tier". Metrics carry no business or store label: the logs hold the ids.

| Alert | What it means | Do |
|---|---|---|
| `ApiServerErrorRate` (page) | More than 2 % of api answers were 5xx for 5 min. Buyers may not be able to order. | Open the api logs and Sentry for the failing route (the "API p95 latency by route" panel names it), then `/readyz`: its body names the failing check (Postgres, Valkey, migrations). A deploy in the last hour: [Rollback](#rollback). |
| `ReadyzDown` (page) | A role's `/readyz` has not answered 2xx for 2 min (`http_url` names the role). | Read the role's `/readyz` body and container logs; Postgres or Valkey down is the usual cause ([Known failure behaviour](#known-failure-behaviour)). |
| `IntakeSpoolNonEmpty` (page) | Orders accepted while Postgres was unreachable wait in the Valkey spool for 5 min. | Fix Postgres first (`pg_isready`, PgBouncer, disk). The `intake-spool-replay` task writes them once `/readyz` is green. Then check `intake_spool_dead_letter_length`: see `IntakeDeadLetterNonEmpty`. |
| `OutboxLag` (page, daytime) | The oldest pending outbox event is older than 5 min: side effects (CAPI, notifications, webhooks) are stalled. | Check the worker is up (`WorkerAbsent`), the `outbox-relay` queue on the Queues dashboard and the `outbox-sweeper` heartbeat. |
| `WebhookBacklog` (page, daytime) | An inbound webhook has waited more than 5 min in `inbound-webhooks`: parcel statuses go stale. | Worker up? Then the queue's failures in Bull Board; a provider that answers `bad-signature` on the "Platform signals" dashboard means its secret changed. |
| `QueueOldestWaitingCritical`, `QueueOldestWaitingBulk` (notify) | A critical queue waits over 5 min, a bulk one over 30 min (`queue` names it). | Worker concurrency and long-running jobs on the Queues dashboard; check the pool's failed set and the circuit breaker log lines. |
| `FailedJobsGrowth` (notify) | More than 100 jobs failed in an hour in a pool. | A provider outage or a poison message: open the failed set in Bull Board, read the last error, fix or retry in bulk. |
| `SchedulerStalled` (page) | `outbox-sweeper`, `job-reconciler` or `carrier-poll-tick` has not succeeded for 3 intervals. Without `carrier-poll-tick`, polled carriers give no statuses. | No worker, or a stuck task lock (clears at its timeout): worker logs for `Scheduled task <id> failed`. |
| `WorkerAbsent` (page) | No platform gauge from the worker for 10 min (the gauges come from the worker only). | Start or fix the worker container; nothing is lost, the backlog drains after. |
| `ValkeyMemoryHigh` (notify), `ValkeyMemoryCritical` (page) | Valkey above 60 % (cache writes off) or 80 % (writes refused, queues stop). | Find what holds the memory: queue sizes on the Queues dashboard, the spool, big key sets (`MEMORY USAGE`); raise `maxmemory` only after that. |
| `VisitorWritesShed` (notify) | Page views are dropped because Valkey is above half its `maxmemory`. | As above; analytics and live counts are incomplete until it falls. |
| `PostgresConnectionsHigh` (notify) | Over 80 % of `max_connections`. | PgBouncer pool sizes (`docs/ops/capacity.md`) and long-held connections (`pg_stat_activity`). |
| `PostgresDiskGrowthFast` (page) | The databases grew by 2 GiB in an hour. | Find the table (`pg_total_relation_size`), then the writer; `visitor_event`, `visitor_session` and `abandoned_checkout` first. |

## Intake alerts

Signals of the order submit (`POST /store/orders`, issue 507): panels "Order submits per minute by answer", "Order submit
latency", "Honoured quote drift" and "Intake spool dead-letter" on "Is buying working?". `orders_intake_total{result}` has
`accepted`, `held` (201), `mismatch`, `used` (409), `refused` (403), `spooled` (202) and `error` (any thrown fault, a 4xx included). The
span `order_intake.submit` carries `result` only. `pricing_quote_mismatch_total` is something else: an order honoured at
its token total although the history recompute differed.

Where a submit spends its time: `intake_phase_duration_seconds{phase}` and the child spans `order_intake.<phase>`
(`verify_token`, `buyer_snapshot`, `quote`, `gate`, `place`; "Intake phase latency p95"). `quote` is one engine quote and
a submit makes two at once; `place` holds the stock-row locks; the worker's replays count too (`job`). Turnstile and the
rate buckets are outside the phases. `quote_token_verifications_total{surface="intake",result}` counts the token checks,
`intake_spool_replay_total{outcome}` the spool entries per replay run (`kept` again in each run that keeps one),
`abandoned_checkout_events_total{outcome}` the sends past the store bucket, `visitor_flush_total{outcome}` the visits.

| Alert | What it means | Do |
|---|---|---|
| `IntakeDeadLetterNonEmpty` (page) | An entry moved to the spool's dead-letter stream `{APP_ENV}:intake:spool:dead` (30 days): an order the buyer saw accepted (202) that was never written. | Read only the `dead` field of the entries (`XRANGE <key> - + COUNT 20` prints the whole entry, which holds the buyer's phone and address: never paste it). `unreadable` entries are a bug in the spool format; a token no hold can carry (`delivery_unresolved` and similar) is a store whose delivery was removed while Postgres was down. Contact the merchant with the entry's order details to enter it by hand from the dashboard, then `DEL` the stream once every entry is handled, or the alert keeps firing. File an issue for the cause. |
| `IntakeSpoolReplayStalled` (notify) | The `intake-spool-replay` task (every 30 s) has not succeeded for 4 intervals: spooled orders would not be written. | Worker up? Then its logs for `Scheduled task intake-spool-replay failed` and the `order_intake.spool.replay` lines; a stuck task lock clears at its timeout. Check `intake_spool_length`: above 0, orders are waiting now. |
| `IntakeQuoteMismatchRatio` (notify) | More than 1 % of submits over an hour answered 409 `QUOTE_MISMATCH` (at least 20 submits). | Prices, offers, delivery fees or stock changed under buyers: look at what the merchant edited in the last hour (a price import, a new offer). Many mismatches right after a deploy or key rotation point at quote token verification (`QUOTE_HMAC_*` ring). |
| `IntakeRefusedSpike` (notify) | More than 5 % of submits over 30 min answered 403 (over a rate bucket and failed the gate). | The spam dashboard (hold reasons) and `spam_gate_decisions_total`: a flood from one source is fine (the gate is working); real buyers refused means a limit is too low (`intake-rate-limits.ts`) or a merchant rule is too wide. |
| `IntakeLatencySlow` (notify) | The submit p95 has been over 600 ms (SLO) for 15 min. | Compare with the Postgres connections and lock waits (stock row locks under a flash sale, ADR 0009), then Turnstile latency (the verify call); the span `order_intake.submit` in traces shows the long ones. |
| `CartQuoteLatencySlow` (notify) | The `cart-quote` route p95 has been over 250 ms (SLO) for 15 min. | Pricing reads: Postgres load first, then the offers and delivery tables; the p95 by route panel shows whether other routes are slow too. |

## Quoting alerts

Signals of pricing a cart (#552), panels "Quote ..." on "Is buying working?". Token checks are
`quote_token_verifications_total{surface,result}`; the key id that signs is `quote_signing_key_info{kid}`.

| Alert | What it means | Do |
|---|---|---|
| `QuoteTokenBadSignatureSpike` (notify) | More than 10 tokens in 15 min failed their signature or named an unknown key id. | From one source it is forgery (rate limits apply, nothing to do). Otherwise check the api and storefront run the same `QUOTE_HMAC_*` ring. |
| `QuoteTokenBadSignatureAfterRotation` (page) | The same, within 24 h of a new key id: the old key was probably removed before its tokens expired. | Put the previous key back in `QUOTE_HMAC_KEYS`, deploy, and remove it only after the quote TTL ([Secret rotation](#secret-rotation)). |
| `QuoteTokenExpiredHigh` (notify) | Over 10 % of checked tokens in an hour were expired. | Check the hosts' clocks, then whether checkout or the intake spool got slow (a replay checks at the receipt time). |
| `UnresolvedDeliveryHigh` (notify) | Over 50 delivery quotes in 30 min had no price; the panel shows the reason. | `no_default_group` or `no_group`: a store has no default pricing option. `not_offered` (a wilaya or method switched off) is on the panel only. `unreadable_weight`: catalog reads. `unknown_town`: geo data and the storefront commune list differ. |

The offer code and limit panels count priced quotes, not buyers: one code counts on each re-quote and again at intake.

## Platform alerts

Panels on the "Platform signals" dashboard (`ops/grafana/dashboards/platform.json`) and the heartbeat panel of "Queues".

| Alert | What it means | Do |
|---|---|---|
| `OutboxDeliveriesParked` (notify) | A consumer ended an outbox delivery `parked` in the last 15 min (`outbox_deliveries_total{result="parked"}`; `consumer` is on the dashboard). The event will not retry by itself. | Find `Outbox delivery <id>:<consumer> of business <id> parked (<code>)` in the worker logs: the code says why. A parked delivery is final: fix the cause, repair the affected data by hand and note it in the incident log. A consumer parking every event is a poisoned consumer: fix it before the backlog grows. |
| `PartitionMaintenanceStalled` (notify) | `partition-maintenance` (daily 02:00 UTC) has not succeeded for 26 h. Partitions are not premade; inserts into the outbox and webhook tables fail when the last premade day ends (7 days). | Worker logs for `Scheduled task partition-maintenance failed` and the per-table lines; fix the cause (a migration lock, a role without `CREATE`); the task runs again at its next schedule. You have days, not hours, but do not wait. |
| `RetentionPurgeStalled` (notify) | A purge that keeps buyer data to its retention missed two daily runs (`abandoned-checkout-purge`, `inbound-webhook-key-purge`, `label-file-expiry`, `parcel-action-purge`, `account-token-purge`) or three 10 min runs (`visitor-session-purge`); `task` names it. Data stays past its policy. | Worker logs for the task id; the purges are safe to repeat and resume. If a table grew past its cap check the `PostgresDiskGrowthFast` signals too. |
| `KekRotationStalled` (notify) | `tenant-secret-kek-rotation` (daily 03:30 UTC) has not succeeded for 26 h. Data keys are not re-wrapped under the current key; nothing breaks while the old key stays in the ring. | Worker logs for `Data key cannot be re-wrapped` and the task failure; do not retire the old key until a run succeeds ([Secret rotation](#secret-rotation)). |
| `TenantSecretsUnreadable` (notify) | A stored secret of `provider` did not open (`secrets.read_failed` lines name the business and ref): its key left the ring, or the row was altered. | Put a missing key back in `TENANT_SECRET_KEKS`. Only if it is lost for good: [Lost key-encryption key](#lost-key-encryption-key). If the data key still opens, the business types that one credential again. |
| `KekRewrapFailing` (notify) | A data key was not re-wrapped under the active key; the job retries. | Worker logs for `Data key cannot be re-wrapped` (business and kid). Keep the old key in the ring until `kek_rewrap_pending` is 0. |
| `CollectionsReconcileStalled` (notify) | The nightly `collections-reconcile` (01:30 UTC) has not succeeded for 26 h; automatic collections may drift from the catalog. | Worker logs for `Store reconcile job dropped` and the task failure; the next successful run repairs the memberships. |
| `VisitorFlushStalled` (notify) | `visitor-flush` (every 30 s) has not succeeded for 4 intervals: page views pile up in Valkey and `VisitorWritesShed` follows. | Worker up? Then Postgres and the flush task logs; the buffer is written on the next run. |
| `StorefrontStoreRefusalsHigh` (notify) | More than one storefront call per second answered the empty 404 of a refused store for 10 min (`tenancy_store_refusals_total`). | After a deploy: the storefront and api disagree on the internal signature key (`kid`) or the store resolution broke, so every store reads 404. Compare the storefront's and api's signing keys, check an archived or renamed store, and the `tenancy.host_cache.*` and `tenancy.host_invalidation.*` log events. A scan from one source is harmless: check the edge firewall logs. |
| `SnowflakeLeaseLost` (page) | A process found another owner on its worker id lease (`tenancy_snowflake_lease_events_total{event="lost"}`). It takes a new id at once. | Read the `tenancy.snowflake.lease_lost` line and check Valkey (restart, eviction, failover). Restart the process if `lease_failed` lines follow. |
| `tenancy_store_archives_refused_total{reason}` (no alert) | A store was not archived: open orders, open returns, a parcel without an answer, or the last store. | Nothing to do: the refusal says what to finish. `tenancy.store_archive_refused` names the store. |
| `HostInvalidationFailing` (notify) | Deleting or publishing a store's cached host failed (`tenancy_host_invalidation_failures_total`). | Check Valkey; `tenancy.host_invalidator.*` lines name the step. It retries for about 30 s, then the entry lives until its TTL (1 day). |
| `JobFailureRatioHigh` (notify) | The queue's runs fail (`jobs_runs_total`); `queue` names it. | Worker logs for that job; the failed set in the dashboard's Scheduled tasks and jobs view. `exhausted` runs do not retry by themselves unless a reconciler owns the row. |
| `BreakerOpenLong` (notify) | A provider failed, and failed again at each probe, more than 5 times in 15 min; `breaker` names it. | Check the provider's status and the `jobs.breaker.opened` lines. Nothing to restart: the breaker closes at the first successful probe. |
| `SemaphoreSaturated` (notify) | Jobs of `queue` were re-queued because their business was at its limit, more than once every 10 s for 15 min. | Find the `jobs.semaphore.saturated` lines and the queue's oldest waiting age. Usually one large import or rebuild: it ends by itself. A leaked lease expires on its own. |
| `SchedulerTaskFailingRepeatedly` (notify) | A frequent scheduled task threw on at least 3 runs in 30 min; `task` names it. Daily tasks are covered by their `*Stalled` alerts. | Worker logs for `Scheduled task <task> failed`; the line carries the error code. The next run catches up once the cause is fixed. |
| `OutboxDeliveryLagHigh` (notify) | The p95 time from an event's creation to its handling by `consumer` was above 300 s for 15 min. | Check the consumer's queue depth and oldest age, the worker, and `jobs_runs_total` failures of that queue. |
| `OutboxConsumerFailingRatio` (notify) | `consumer` retries, fails or parks more than a fifth of its attempts. | Worker logs for `Outbox delivery` lines of that consumer. Fix the cause before the retries run out: a delivery that ends `failed` has to be [put back](#put-a-failed-delivery-back). |
| `OutboxEventsFailing` (notify) | `consumer` gave up on an event in the last hour, after all its attempts. What it does for that event did not happen and will not by itself. Stock and money consumers have `StockEventsFailing` and `FinanceEventsFailing` instead. | 1. Find `Outbox delivery <outbox id>:<consumer> of business <business id> failed` in the worker logs: it ends with the error code, or with `attempts exhausted` when the worker died in the last attempt. 2. Fix the cause. 3. [Put the delivery back](#put-a-failed-delivery-back) before the event is 6 days old. |
| `OutboxEventsFailing` with consumer `unknown` (notify) | Events were waiting for a consumer that this version no longer has: a deploy removed or renamed it, or a rollback went back to a version without it. Nobody had touched them for 48 h, so the `outbox-sweeper` task ended them as failed. Nothing was done for them. They are only the events that were already waiting: later ones, relayed while the consumer was missing, have no delivery at all and raise no alert. | 1. Search `outbox.delivery.consumer_unknown` in the worker logs: `consumer` is the real name, with `outboxId` and `businessId`. 2. Find the deploy that took that name away. Removed on purpose: ask whoever removed it whether these events still mattered, and repair by hand what is missing. 3. Removed or renamed by mistake, or rolled back: deploy a version that has the consumer under that name again, then [put each delivery back](#put-a-failed-delivery-back) with the real name before its event is 6 days old: about 4 days are left when this alert comes. Without such a version the command refuses: no consumer of that name is registered. 4. This does not repair the events relayed meanwhile: [list them](#events-relayed-while-their-consumer-was-missing). |
| `JobsGivenUp` (notify) | The worker died, or was stopped, while it did a job of `queue`, and the job's row used all its attempts or stood still too long. The `job-reconciler` task ended the row as failed; nothing runs it again. `source` says what it was. | Find the row in the worker logs, then why the worker stopped (out of memory, a deploy, a full disk). `parcel-labels` (`parcel.labels.given_up`), `order-exports` (`order-export.failed` with `catalog-import.job-stalled`) and `catalog-import-jobs` (`catalog_import.job.failed`): the merchant sees the failure and asks again; tell them if it was a large one. `dispatch-parcels` and `parcel-actions`: the order page says what failed, see [Carriers and dispatch](#carriers-and-dispatch). |
| `CheckoutClientFailures` (notify) | Buyers' browsers reported more than 10 failures of one step in 15 min (`storefront_client_issues_total`); `event` names it. The endpoint is public, so a burst with no matching api errors may be abuse. | Compare with api 5xx and latency, order intake results and the storefront's `storefront.store_api.upstream_failed` lines. Place a test order on a store. |
| `StorefrontRevalidateFailing` (notify) | A `storefront-revalidate` or `storefront-projection` job used all its attempts. | Worker logs for the job; check the storefront is reachable at its internal URL with the same signing key. Saving the store or product again queues a new refresh. |
| `ProjectionLagHigh` (notify) | More than 10 % of product changes took over 1 min to reach the storefront's projection, for 10 min. | Depth and age of the `catalog-effects` queue; a bulk import or rebuild usually ends by itself. |
| `StorefrontServerErrorRate` (page, daytime) | More than 2 % of the storefront's requests answered 5xx for 5 min (`storefront_request_duration_seconds`). | The dashboard's latency panel names the route. Check the api and Valkey, then Sentry for the render error. Roll back if it follows a deploy. |

Signals without an alert yet: `rate_limit_decisions_total{policy,result}` (denied by policy, on the dashboard; a login
lockout also logs `auth.login.locked` with `keyKind` only, no e-mail or address), `inbound_webhooks_total{provider,result}`
(`WebhookSignatureFailures` watches `bad-signature` only; `no-secret` is an account whose merchant has not saved the
webhook secret yet) and `job_reconciler_requeued_total{queue,source}`.

## Auth and access

Rules of the `cod-access` group; dashboard "Auth and access" (`auth.json`). No label or log line carries an address, an e-mail or a token.

| Alert | What it means | Do |
|---|---|---|
| `AuthLockoutSpike` (notify) | More than 30 logins refused by a lockout or a limit in 15 min. | Compare `auth_logins_total` by result: many `bad_credentials` with it is stuffing. Check the edge firewall logs and block the source there; `auth.login.locked` lines count the lockouts. |
| `AuthEmailFailing` (page, daytime) | More than 10 account email attempts failed in 15 min, and most attempts fail. | Read the `auth.email.failed` lines (`reason`). Check the SMTP provider and its settings; queued emails retry, a user can ask again after. |
| `OAuthProviderFailing` (notify) | More than 5 code exchanges with a provider failed in 15 min. | Read the `auth.oauth.failed` lines (`reason`, `status`). Check the provider status, the client secret and the redirect address. Password login still works. |
| `TurnstileUnavailable` (notify) | Turnstile did not answer, or refused our secret, more than 3 times in 10 min (`surface`). | `result="unavailable"`: check the provider status; sign-ups are let through meanwhile, watch the spam holds. `result="secret_rejected"`: every check is refused, fix `TURNSTILE_SECRET_KEY`. |
| `RateLimiterFailingOpen` (notify) | Valkey is unreachable and policies that fail open allow every request. | Fix Valkey first ([Known failure behaviour](#known-failure-behaviour)). Login and token policies keep limiting from memory. |

## Carriers and dispatch

Signals of `plugins/carriers` (P5.S1): dashboard "Are parcels moving?" (`ops/grafana/dashboards/delivery.json`),
alerts in the `cod-delivery` group. Metrics carry the catalogue key of the carrier system and closed codes; the logs
carry ids: `carriers.dispatch.{started,succeeded,failed,put_off,not_queued,answer_unsaved,refused,give_up_failed}`,
`carriers.takeover.{taken,faulted}`, `carriers.doubt.ended`, `carriers.call.faulted`,
`carriers.breaker.open` and `carriers.account.auth_failed`. No line holds a buyer value, a carrier's wording or a
credential. `answer_unsaved` (error): the carrier said yes to a parcel whose row was over or had its number; look its
`reference` up in the carrier's portal, and cancel it there unless the order's parcel is that one.

| Alert | What it means | Do |
|---|---|---|
| `DispatchFailureRatioHigh` (notify) | For 15 min more than 20 % of a carrier system's parcels failed for a carrier or platform reason (`carrierUnavailable`, `carrierNoAnswer`, `carrierRateLimited`, `carrierRejected`), with at least 5 parcels. | On the dashboard, the reason and the call results say which. `unavailable` / `no_answer` and `carriers.breaker.open`: the carrier is down or slow, tell the merchants to dispatch again later (orders stay Confirmed). `carrierNoAnswer` may mean the carrier has the parcel: the merchant checks its portal before sending again. `rate_limited`: check the system's limit in `plugins/carriers/data/catalogue.json`. `carrierRejected` or `carriers.call.faulted`: the adapter and the carrier's API disagree, read the class name and fix forward. |
| `ParcelDispatchOverdue` (notify) | A parcel has been `dispatching` for longer than it may (`parcels_dispatch_overdue`). `accepted="true"`: the delivery company has it, and 15 min later it is still not shipped here. `accepted="false"`: it is 15 min past its own limit and nothing ended it. The limits (`limit-data.json`): 15 min once this dispatch asked the carrier (`dispatchGiveUpMinutes`), 2 h while it waits its turn (`dispatchWaitMinutes`), also when it is sent again after a doubt. A batch of 100 orders takes about 13 min at a slow carrier, 200 about 25, and neither rings. | Find it: `SELECT id, "businessId", "carrierAccountId", attempts, "callStartedAt", "nextAttemptAt", "trackingNumber" IS NOT NULL AS accepted FROM parcel WHERE state = 'dispatching' ORDER BY "stateAt" LIMIT 20;`. Worker up (`WorkerAbsent`)? The `dispatch` queue and `job-reconciler` on "Queues"; the `carriers.dispatch.put_off` lines name why (`why`). `create_grace`: the carrier says it has no parcel too soon after a create that got no answer; the job asks again when the carrier's own `lateCreateSeconds` is over (900 s in today's adapters; at least `createGraceSeconds`, 120 s, of `packages/shared/src/carriers/limit-data.json`), and at most five calls later the parcel ends by itself. `not_reached` (the carrier was down while its towns were read) and `breaker_open` (the account's breaker is open): nothing was sent; the job tries again after 60 to 120 s, five tries at most, then ends as `carrierUnavailable`. A parcel past its limit is ended by its own attempt or, every 5 min and also without the queue, by the task `carrier-parcel-takeover` (see `CarrierTasksStalled`): one the carrier was asked about ends in doubt, one never sent as `carrierRateLimited`, `carrierUnavailable` or `dispatchFailed`. When attempts keep failing on our side, the order's reads are the thing to fix, see `OrderReadModelDrift`. `accepted` false for long means the end itself fails: `carriers.dispatch.give_up_failed` names the parcel and the error class, usually units that can't go back on the shelf. Fix that error and the next run ends it; until then the product can't start or stop being counted, and staff are told to contact support. `accepted` true: the carrier has the parcel and only our own save fails, so fix that error and the next attempt ships it; it does not stop a count; never set the row to `failed` by hand, or the order could be sent twice. An order cancelled by hand meanwhile does not hold its parcel up: it ends `dispatched` with its tracking number on the Cancelled order, the order page warns of it, a `carriers.dispatch.order_not_shipped` line names the ids and the order's state (`heldIn`), and `dispatch_attempts_total{result="succeeded",reason="orderNotShipped"}` counts it; the merchant calls the parcel back in the carrier's own portal. |
| `ParcelTakeoverFaulted` (notify) | Within an hour, asking a carrier about an unconfirmed parcel failed on our side (`parcel_takeovers_total{result="faulted"}`). | `carriers.takeover.faulted` names the parcel and the error class; fix forward. The task asks again. |
| `CarrierTasksStalled` (notify) | `carrier-price-sync` (every minute) has not succeeded for 15 min, or `carrier-parcel-takeover` (every 5 min, runs up to 30 min) for 45 min. While that one stalls, parcels past their limit are not ended either, unless their own attempt does it, and `ParcelDispatchOverdue` may ring too. | Worker up? Its logs for `Scheduled task <task> failed`; a stuck task lock clears at its timeout. |
| `CarrierAuthRefused` (notify) | Within an hour a carrier system refused our login at least 3 times (`carrier_call_duration_seconds_count{result="auth"}`). | `carriers.account.auth_failed` names the account. One account: the merchant types the credentials again. Many: the carrier changed its sign-in; compare `plugins/carrier-<system>/API-SOURCE.md`. |
| `ParcelInDoubtLong` (notify) | For more than 24 h nobody has known whether a carrier has a parcel (`parcel_in_doubt_oldest_seconds`, of orders not finished yet; `parcels_in_doubt` counts all). Its units stay off the shelf, and its order can't be edited or cancelled. | Find it: `SELECT id, "businessId", "codOrderId", "carrierAccountId", "stateAt", "lookupAt" FROM parcel WHERE state = 'failed' AND "callStartedAt" IS NOT NULL AND "trackingNumber" IS NULL AND "foundNumber" IS NULL AND "neverSentAt" IS NULL ORDER BY "stateAt" LIMIT 20;` (a later parcel with the same `reference` answers for an older one). Tell the merchant to look the parcel up at the delivery company and to answer on the order page: "It was never sent" or "The carrier has it". Never answer for them. If they find its products in the shop, they count them, packed or not, and answer "yes" when the count asks about this order: the units come back by themselves once the parcel was never sent. |
| `ParcelNotAdopted` (notify) | Within an hour a carrier was found to have a parcel no order follows. Its own order can't, and none was made for it: another parcel of the order is still being sent (the timed check settles it after that), a member had said "never sent" and must click once, a product in it was deleted, the order is an exchange, or making the order failed (`parcel_takeovers_total{result="not_adopted"}`). It is not tracked, and its goods, cash and return are in no figure. | `carriers.doubt.ended` with `result: not_adopted` names the parcel and the order. Tell the merchant: if the order page offers "The carrier has it" or "Make an order for it", use it. A `carriers.takeover.faulted` line just before says why an order could not be made; the timed check tries again. Otherwise it offers "Deal with it by hand": ask the carrier to cancel the parcel or send it back (the warning goes by itself once the carrier shows it as cancelled), then the merchant says there whether the goods came back. If they did not, they leave the stock as a loss. If they did, it asks for each product counted since whether it was back at that count already. A parcel of an archived store can't be answered and is in no gauge. That ends the case for good: later reports of the number are passed by, and the app books no money for the parcel. |
| Unconfirmed parcels | The task `carrier-parcel-takeover` and unknown webhook numbers ask the carrier about parcels whose create got no answer (`parcel_takeovers_total`, panel "Unconfirmed parcels settled or found"). | `taken`: found and shipped. `taken_outdated`: the same, sent with older contact details or an older amount, so tell the merchant to check it in the carrier's portal. `none`: the carrier proved it never had the parcel, and the units are back. `member`: staff answered. `own_order`: its order could not follow it, so an order of its own was made (`ownOrderId` in the log line, span `carriers.parcel.own_order`). `not_adopted`: see `ParcelNotAdopted`. `handled_by_hand`: no order could follow it, and staff ended the case (the order's history says who, and whether the goods came back). `faulted` is a fault of ours, read the class name. |
| `CarrierAdapterProblems` (notify) | Within an hour at least 5 answers of a carrier system could not be used (`carrier_adapter_problems_total`, P5.S4). `answer_unreadable`: a status or shape the adapter does not know. `place_unmatched`: a commune (or the departure wilaya) that is not in the carrier's lists by name, or is there twice; its parcels fail as `townUnavailable`, which `DispatchFailureRatioHigh` does not count. `price_unreadable`: a price that is no whole amount above 0. | The `carriers.adapter.problem` lines give the `operation` and the HTTP `status`; they never hold the answer. `create` or `find`: parcels may exist at the carrier without us knowing, so stop new ones first: switch the flag `experimental-carriers.enabled` off ("Feature flags", or the business's override). That stops new connections, new credentials and new parcels; lookups, cancels and tracking go on. Then compare the API with `plugins/carrier-<system>/API-SOURCE.md` and fix forward. Maystro cannot look a parcel up: its unanswered creates (`carrierNoAnswer`) are checked by hand in its portal before anyone dispatches again. Maystro's `create` also covers making its products. `place_unmatched`: find the spelling the carrier uses and correct the name in geo. A 403 while a merchant connects also counts here (`operation: check`): the account is saved unchecked. |
| `CarrierFeeAdded` (notify) | A carrier's answer to a create named a delivery fee on a parcel we sent with none (`problem="fee_added"`, P5.S7, today Elogistia only). The parcel exists, and its buyer may be asked for more than the order's total. | Stop new parcels first: switch the flag `experimental-carriers.enabled` off. Look the parcel up in the merchant's Elogistia portal: what does the courier collect? If it is more than the order's total, the merchant corrects or cancels it there. Then fix `paramsOf` in `plugins/carrier-elogistia/domain/parcel-params.ts` (D5700). |
| `CarrierPriceSyncFailing` (notify) | Within 6 hours at least 10 price syncs of a carrier system got no usable prices (`carrier_price_syncs_total`, P5.S4). `unavailable`: no answer, tried again every 15 minutes (a sign-in that could not be checked: daily). `no_prices`: the carrier gave none, usually a wrong departure wilaya. `faulted` (`carrier_system="unknown"`): a fault of ours. `unusable`: prices that cannot be written. `rate_limited`, `auth` and `unused` do not count. The fee groups keep their last prices, so quotes go on. | The `carriers.price_sync.ended` lines name the `accountId` and `result`; `carriers.price_sync.faulted` is a fault of ours. One account: its merchant sees the reason on the Carriers tab. Every account of the system: the carrier is down (see `carrier_call_duration_seconds` and `BreakerOpenLong`), or its API changed (see `CarrierAdapterProblems`). Nothing syncs at all: the task `carrier-price-sync` runs every minute in the worker; look at `scheduler_task_runs_total{task="carrier-price-sync"}`. |
| `WebhookSignatureFailures` (notify) | Within an hour at least 3 webhooks of `provider` were refused with 401 because their signature did not match the account's secret (`inbound_webhooks_total{result="bad-signature"}`, issue 557). Those accounts get no statuses, silently. | The `Inbound webhook refused: provider=… account=… outcome=bad-signature` lines name the account. One account: its webhook secret is mistyped or was changed at the carrier (one never saved counts as `no-secret`, without an alert); the merchant types it again in the carrier account. Every account of the provider: the carrier changed how it signs; compare `plugins/carrier-<provider>/API-SOURCE.md` and fix forward. Never accept an unsigned webhook meanwhile. |
| `InboundWebhookFailures` (notify) | Within an hour at least one stored webhook of `provider` ended `failed`: its 10 attempts are used up, or the reconciler found it with none left (`inbound_webhook_processing_total{result="failed"}`, issue 557). Its statuses are not applied, unless `lastError` says `webhooks.prepare-incomplete`: then the known events were applied. Only a webhook with a valid signature gets this far. | The worker's `Inbound webhook … failed: …` lines name the id and the error class; `SELECT "id", "receivedAt", "provider", attempts, "lastError" FROM inbound_webhook WHERE status = 'failed' ORDER BY "receivedAt" DESC LIMIT 20;` lists them (never paste `payload`: it holds buyer data). One error on every row: our handler or the carrier's format changed, fix forward. A failed row does not run again by itself; the carrier's next event or poll brings the parcel up to date. |
| `WebhookAckSlow` (notify) | For 15 min the p99 of the answer to a verified webhook has been over 1 s (`inbound_webhook_ack_seconds`, at least 20 answers in 15 min). A carrier that gets no answer in time sends again, and may switch the webhook off. Refused requests are not timed. | The span `webhook.receive` in the traces shows where the time goes: the account lookup, the signature, one transaction or the job's queueing. Postgres first (`PostgresConnectionsHigh`, lock waits), then Valkey. |
| `WebhookKillSwitchOn` (notify) | The flag `inbound-webhooks.enabled` has been off for 5 min (`webhooks_kill_switch_state` is 1): every webhook gets 503 with `Retry-After` and nothing is stored. | Someone switched it off on purpose: ask who and why. Switch it on again as soon as the cause is fixed; carriers give up after their own number of retries, and what they gave up on is lost. Flags that cannot be read count as on for the gateway and leave the gauge without a value. |

Webhook signals without an alert (issue 557, panels on "Platform signals"): `inbound_webhook_processing_seconds{provider}`
(receipt to handled, retries included; SLO p95 under 2 min), `inbound_webhook_backlog` (stored, not yet handled;
`WebhookBacklog` watches their waiting time) and `internal_only_rejections_total{reason}` (calls the internal-only guard
refused). Strangers can raise the last one at will, so it never alerts; `StorefrontStoreRefusalsHigh` covers a key
mismatch of our own. `webhook.process` is a child of `job.run`, whose link leads to the `webhook.receive` that queued it.

The Ecotrack systems (`ecotrack`, `dhd`, `anderson`, `tsl`, `navex`, `48hr`, `packers`, P5.S5) share one adapter and log
the lines above under their own `system`; they send no webhook, so `tracking.poll.*` tells of their statuses. For
`ecotrack` the merchant types the address of the platform, and the account is saved even when that is wrong:
`carriers.account.credentials_checked` then says `unchecked`. Reason `carriers.unavailable`: no public server is there.
Reason `carriers.no-answer` with `carriers.adapter.problem` (`operation: check`): a server answers that is no Ecotrack
platform. One account: the merchant corrects the address and types the token again. Every account of a brand: its host
in `plugins/carrier-ecotrack/data/systems.json` is wrong (none is confirmed yet), fix it there.

`order_db_conflict_total{flow,outcome}` (panel "Order lock conflicts" on "Platform signals", no alert): an order write
lost a lock race (`flow` is `checkout` or `action`; the `order_db_conflict` line adds the SQLSTATE). `retried` is normal
under load; a steady `gave_up` (the caller got the error) means two flows take locks in different orders: compare the
flow with `ORDER_LOCK_ORDER` (`@cod/shared`), and check `pg_stat_activity` for a transaction holding rows for long.

## Catalog

Signals of `plugins/catalog-import`, `catalog-packs` and `collections-rules` (issue 551): dashboard "Catalog"
(`ops/grafana/dashboards/catalog.json`), alerts in the `cod-catalog` group. Metrics carry kinds and outcomes only; the
log events (`catalog_import.job.{failed,dropped}`, `collections.recompute.{failed,dropped}`) carry job ids and codes.

| Alert | What it means | Do |
|---|---|---|
| `CatalogImportFailing` (notify) | More than 2 import or export jobs (`kind`) failed in 30 min. | Read the `catalog_import.job.failed` lines. `job-store-unavailable`: the store is archived or suspended. Otherwise find the error of that job id in Sentry and Bull Board (`imports-exports`); a stalled worker shows on "Queues". |
| `CollectionsVersionCheckFailing` (notify) | A process could not queue the reconciles of collections built with an older rule format. | Check Postgres and Valkey, then restart the process (the check runs at boot; the alert holds until then). The nightly reconcile covers every store meanwhile. |

## Tracking

Signals of `plugins/tracking` (P5.S2): the same dashboard (`delivery.json`), alerts in `cod-delivery`. Logs carry ids and
codes only: `parcel.event.{failed,after_terminal}`, `parcel.undispatch.{failed,conflict}`, `parcel.late_scan.failed`,
`tracking.parcel_action.settled` (settled in the request) and `carriers.parcel_action.ended` (settled by the worker).
The daily `parcel-action-purge` deletes the requests that ended over 30 days ago (`plugins/carriers/data/retention.json`).
Spans `tracking.apply_event`, `tracking.undispatch`, `tracking.labels`, `tracking.poll`.
Carriers without webhooks are polled (P5.S5): `carrier-poll-tick` queues one job per account on `carrier-polling` every
5 minutes. `tracking.poll.unanswered` (warn: `businessId`, `accountId`, `system`, `result`, `why`) is a question without
an answer; `tracking.poll.faulted` (error) a parcel whose answer we could not apply.
Label PDFs are jobs on `documents` (`parcel_label_job`): `parcel.labels.failed` names the error class of a run (3 tries),
`parcel.labels.not_queued` a job the reconciler queues again within minutes, `parcel.labels.pdf_unusable` why a
carrier's PDF is not printed (`reason`: `too_large`, `job_too_large`, `too_many_pages`, `unpacks_too_large`, `unreadable`,
`crashed` or `timeout`; `bytes`; the limits are in `plugins/tracking/domain/constants.ts`). The others are printed, and a
page names the one that is not; a `TypeError` on every label points at our own code. Carriers' PDFs are read in a process
of their own (`label-join.process.js`), which may end without harm to the worker. The
daily `label-file-expiry` deletes our own PDFs and their jobs after 7 days
(`plugins/tracking/domain/labels/label-files.json`); `parcel.labels.expiry_failed` names a file the store would not
delete, tried again the next day. Carrier labels under `documents/` are never touched.

| Alert | What it means | Do |
|---|---|---|
| `ParcelActionStuck` (notify) | An undispatch, validation or refresh has been open over 10 min. | `SELECT "id", "businessId", "kind", attempts, "nextAttemptAt", "createdAt" FROM parcel_action WHERE status = 'open' ORDER BY "createdAt" LIMIT 20;`. Worker up (`WorkerAbsent`)? Check the `dispatch` queue, `job-reconciler` and the `carriers.parcel_action.put_off` lines (`why`). |
| `UndispatchFailing` (notify) | More than 3 undispatches or validations failed in 30 min (`kind` names which). | The `reason` label names why: `carriers.no-answer` (carrier down, safe to ask again), `tracking.settle-failed` (the carrier cancelled but our own save fails: fix that error; see `parcel.undispatch.failed`). `parcel.undispatch.conflict` (delivered or returned first) is expected and not counted. |
| `CarrierPollFailing` (notify) | For 15 min, over 1 h, at least 10 status questions to a carrier system failed (`carrier_polls_total{result="failed"}`: no answer or unavailable) and they are more than half of those answered or failed. Its parcels keep their old statuses; each is asked again later and later, up to 6 h apart. | `tracking.poll.unanswered` names the account and `why`. Every account: the carrier is down or slow (see `carrier_call_duration_seconds` and `BreakerOpenLong`). Due parcels: `SELECT "id", "businessId", "carrierAccountId", "nextCheckAt", "lastCheckedAt", "failedChecks" FROM parcel WHERE state = 'dispatched' AND "trackingStatus" NOT IN ('delivered', 'returned') AND "carrierDeletedAt" IS NULL AND "nextCheckAt" <= now() ORDER BY "nextCheckAt" LIMIT 20;`. Nothing to reset: polling goes on by itself. |
| `CarrierPollParcelsLost` (notify) | Over 6 h at least 20 checked parcels of a carrier system got no status (`carrier_polled_parcels_total`, `missing`: not in the answer; `unknown`: the carrier says it has no such parcel; `failed`: applying it threw), more than a fifth of those checked. | `failed`: a fault of ours, read `tracking.poll.faulted` (`parcelId`, error class) and fix forward. `missing` or `unknown`: check in the carrier's portal that the parcels exist and the account is the one that sent them: `SELECT "id", "businessId", "carrierAccountId", "failedChecks", "unknownChecks", "lastCheckedAt", "nextCheckAt" FROM parcel WHERE "failedChecks" + "unknownChecks" > 0 AND "carrierDeletedAt" IS NULL ORDER BY "failedChecks" + "unknownChecks" DESC LIMIT 20;`. After four `unknown` in a row, 6 h apart, a parcel is no longer polled and the merchant sees "No longer at the delivery company". If a carrier said so wrongly, `UPDATE parcel SET "carrierDeletedAt" = NULL, "unknownChecks" = 0, "nextCheckAt" = NULL WHERE …` starts the polls again; a merchant does the same with "Refresh status". |
| `ParcelEventFailures` (notify) | More than 5 status updates failed in 15 min. | `parcel.event.failed` names the parcel and the error class. A carrier's next poll or webhook retry applies it again once fixed. |
| `LateParcelScanStalled` (notify) | The hourly `late-parcel-scan` has not succeeded for 3 h. | Worker up? A run fails when any business fails: search the worker logs for the task id and `parcel.late_scan.failed`. The next run catches up. |
| `ParcelLabelsFailing` (notify) | More than 2 label requests or job runs failed on our side in 30 min (`parcel_labels_total{outcome="failed"}`; one job has 3 tries). Refusals do not count (`parcel.labels.refused` has the code). | `parcel.labels.failed` names the error class. Check object storage, `parcel.labels.pdf_unusable` and the `documents` queue. |
| `ParcelEndBackfillStalled` (notify) | The nightly `parcel-end-backfill` (03:20 UTC) has not succeeded for 26 h. It gives a recorded end to parcels that ended under a version that kept none. One parcel that fails is enough: the others are done, then the run counts as failed. | Search `parcel.end.not_recorded` in the worker logs: one line per parcel, with `businessId`, `parcelId` and the error class. Fix the cause; the next night tries again, and running twice changes nothing. Without that line, `Scheduled task parcel-end-backfill failed` has the error class: a page of orders could not be read, or Postgres was away. Without either, check the scheduler (`SchedulerStalled`, `WorkerAbsent`). Do not add rows by hand. |
| `ParcelEndBackfillNeverRan` (notify) | No run has ever succeeded, a day after its first night. | As above. |
| `ParcelOrderNotReopened` (notify) | Staff or the carrier corrected how a parcel ended, but its order could not go back to Shipped: the order was not Delivered or Returned, or its fulfilments do not hold every unit (`parcel_orders_not_reopened_total`). The parcel, its end and the stock are right; the order's status and its cash payment are not. | `codOrderId` is in `tracking.order-not-reopened`. Compare the order's fulfilments in the admin with its lines and tell the business which units no parcel holds. An order whose fulfilments were moved in the admin before that was refused (issue 803) can end here; any other is a fault of ours: file it with the `codOrderId`. Do not edit rows. Until it is settled, the order's status is not to be relied on: read the parcel in the tracking page. |

## Returns and exchanges

Signals of `plugins/returns` (P5.S3): panels on `delivery.json`, alerts in `cod-delivery`. Logs carry ids, codes and
counts only: `returns.opened`, `returns.open.{refused,failed,skipped}`, `returns.processed`,
`returns.process.{refused,failed}`, `returns.exchange.{placed,refused,failed,conflict}`. Spans `returns.process`,
`returns.exchange`. A refusal is counted as `outcome="refused"` and is not a fault. Which unit arrived, the paid or the
refused one: `returns.arrived_first_{chosen,unchanged,refused,failed}` and `returns_arrived_first_total{first,outcome}`.

Returns are opened by the `returns-open` outbox consumer. It is covered by the outbox alerts of "Platform alerts":
`OutboxConsumerFailingRatio` (`consumer="returns-open"`, from 10 attempts in 15 min), `OutboxDeliveriesParked` (a
malformed event) and `OutboxDeliveryLagHigh`, and by `ReturnOpenFailing` below.

| Alert | What it means | Do |
|---|---|---|
| `ReturnOpenFailing` (notify) | More than 2 returns could not be opened because of a fault in an hour (`returns_opened_total{outcome="failed"}`). | `returns.open.failed` names the order, the kind and the error class. The consumer retries; a return opened by hand is asked for again once fixed. |
| `ReturnProcessingFailing` (notify) | More than 3 requests to process a return failed on the server in 30 min. | `returns.process.failed` names the return (or, when it failed before finding the return of an exchange, the exchange's `codOrderId`), the error class and the SQLSTATE; moving the stock is part of the request, so a fault of `plugins/inventory` shows here too. Nothing was written and no unit moved: once the fault is fixed, staff process the same returns again. Check the database and the last deploy. |
| `AcceptanceFailing` (notify) | More than 3 requests to say what a buyer kept of a parcel failed on the server in 30 min. | `returns.acceptance_failed` names the order, the action (`record`, `correct`, `undo`), the error class and the SQLSTATE. Nothing was written: cash, kept units, the return of the refused goods and `order.acceptance_changed` go in one transaction. Once the fault is fixed, staff send the same form again. `returns.acceptance_refused` is no fault: its code says why. |
| `ReturnStockFailing` (notify) | The stock of a return could not move: `move` is `processed` (a return being processed) or `reversed` (one undone by a parcel's correction). One is enough, since the same return may never go through. Lock conflicts don't count: the member is told to try again. | `returns.stock.failed` names the return, its order, the error class and the SQLSTATE. The whole request was rolled back: the return, the parcel's end and the shelf are as before. Fix the cause (`plugins/inventory`, the database, the last deploy), then have staff ask again. Never adjust the shelf by hand instead. |
| `ExchangeReturnConflict` (notify) | An exchange was delivered, but the return of the first order's goods could not be reopened: those goods may already be counted in another return or exchange. | Take `codOrderId` and `exchangeOrderId` from `returns.exchange.conflict`; both order pages show the warning. Ask the business to check on both orders: which goods the courier took back (compare with the returns and exchanges already on the first order, so no unit is restocked or credited twice) and what cash was collected on delivery of the exchange against what was due. Nothing is corrected by itself. If the units come free (the other return is cancelled), the return reopens. |

## Stock

Signals of `plugins/inventory` (P6.S1): alert in `cod-delivery`, panel "Stock events per hour" on `delivery.json`. Stock
follows orders, and every end of an order or its parcel, through the outbox consumer `inventory-orders`, on the
`order-effects` queue; every failed attempt logs
`inventory.sync_failed` with the topic, the ids and the error class. A return moves its stock itself, in the transaction
that processes or reverses it: no delivery is involved, and a fault leaves the return as it was.

Dashboard "Inventory" (`ops/grafana/dashboards/inventory.json`). `stock_movements_total{item,reason,direction}` and
`inventory.movement` tell each change of the shelf. The reason `found_after_count` puts back units that were found at
the carrier after a count had already left them out, so that they are not taken from the shelf twice. A count
beside an unconfirmed parcel says whether the parcel's units are in its number (`countedShipments` of its line; 6d-1): `inventory_count_answers_total{outcome}` is `asked` per question shown, `counted`
or `left_out` per answer saved, and `changed` per count refused because the units came back meanwhile;
`inventory.count_answered` names the orders. No alert: the member sees the refusal and counts again.
`inventory_removals_blocked_total{kind}` is an option or a product that was not removed because units of it are
`on-shelf`, `damaged`, `held` for orders or `with-carrier`; `inventory.removal_blocked` names the variants. No alert: the
member reads what is left. `inventory_options_renamed_total` counts the old options that became a new one in a save and
kept their stock; `inventory.kept_under_new_options` names them, and no stock movement is written. `stock_option_moves_total{outcome}` counts the requests to
move units to another option of their product, `inventory.moved_to_option` names both. `stock_sheet_rows_total{outcome}` counts the rows of confirmed
sheets, `stock_sheet_duration_seconds{step,outcome}` times each preview and each confirmed part (the proxy gives up after
30 s), and `inventory.sheet_applied` names the sheet with its counts. `sold_out_changed_total{to}` counts counted variants
whose units for sale reached 0 (`sold-out`) or came back (`on-sale`), once per transaction, by what it changed from its
first step to its last; a first count above 0 is an `on-sale` too.
`parcel_ends_from_history_total{outcome="unknown"}` is an ended parcel whose history tells no end: `parcel.end.unknown`
names it. Spans `inventory.sync` (an order followed), `inventory.sheet`, `inventory.transfer`, `inventory.consolidate`.

The reason `entry_corrected` puts a mistyped stock entry right: `inventory.movement` adds `correctsMovementId` and
`correctedUnits`, and its `quantity` is 0 when a later count, or counting that stopped, left nothing to move.

Packs (P6.S7): dashboard "Inventory" (`ops/grafana/dashboards/inventory.json`). `pack_lines_priced_total{outcome}` counts
each pack line of a quote once; a cart priced again (order submit, staff order, hold release, order edit) adds only the
lines it refuses. `pack.refused`, one line per cart, names the store, how many lines were refused and the first five
different ones with their reason. `pack.unavailable` names a pack that went off
sale because a product in it is gone, unpublished or no longer fits. `pack_orders_total{channel}` counts the orders placed
with a pack. A rise of `pack_changed` after a merchant edits a pack is normal; of `choice_needed`, look at the last
storefront or dashboard deploy. The nightly check of the units in packs is [`PackUnitsMismatch`](#order-operations).

| Alert | What it means | Do |
|---|---|---|
| `StockEventsFailing` (notify) | A delivery to `consumer` ran out of attempts in the last hour. The history and the frozen buy price of that order are behind. A malformed event is `OutboxDeliveriesParked`. | Find `codOrderId` and the error class in `inventory.sync_failed` and fix the cause, then [put the delivery back](#put-a-failed-delivery-back). Any later event of the same order, or its return, brings it up to date too, since the figures are worked out from the order. Never adjust the shelf by hand instead. |

## Finance

Signals of `plugins/finance` (P6.S3): dashboard "Finance" (`ops/grafana/dashboards/finance.json`), alert in `cod-delivery`.
Finance hears what happens elsewhere through seven outbox consumers on the `order-effects` queue:

| Consumer | `source` | What is missing when its event is lost |
|---|---|---|
| `finance-stock-purchase` | `stock-purchase` | The cost of a stock purchase is not taken out of the wallet |
| `finance-stock-correction` | `stock-correction` | The wallet still holds the cost of units that never came, or misses that of units that did |
| `finance-return-fee` | `return-fee` | The fee of a returned parcel is not among the carrier's charges |
| `finance-refund-due` | `refund-due` | A refund to a buyer is not on the list, or shows an old amount |
| `finance-lost-parcel` | `lost-parcel` | A lost parcel has no compensation to ask for, or one found again still has |
| `finance-end-corrected` | `end-corrected` | A delivery or return that was wrong still counts: cash the carrier paid, or its return fee |
| `finance-salary-paid` | `salary-paid` | A salary that was paid is neither a cost nor taken out of the default wallet |

The correction of a stock entry waits for its purchase: until `finance-stock-purchase` has posted that one, each attempt
fails with `finance.stock-purchase-not-posted`, 8 tries in about 2 minutes. When it is given up, put the delivery of the
purchase back first, then that of the correction.

A purchase that ended `parked`, or whose event is older than 6 days, can't be put back, so its corrections can't be posted
either. Leave all these deliveries as they are. Instead, have what the units that really came cost (their number after the
last correction, at the price of the entry) entered by hand as money spent from the default wallet, which would have paid.
Nothing when none came. A later correction of the same entry fails too: enter its difference by hand as well. Note it in
the incident log. Nothing is counted twice, since neither delivery can post any more.

`finance_events_total{source,outcome}` counts every attempt: `failed` includes attempts that succeed later, so the alert
reads the outbox's own count of deliveries given up. `finance_ledger_entries_total{type}`, `finance_collections_total{outcome}`
and `finance_due_entries_total{kind,entry}` count entries after their commit.
`carrier_collection_duration_seconds{step}` times a payout from its start to its commit, without repeated or refused
requests. Spans `finance.collection.record`, `finance.collection.opening-balance`, `finance.collection.undo`.

Logs, with ids and amounts only: `finance.event.failed`, `finance.ledger_entry` (a salary or its correction without the
amount), `finance.salary.handled` (business, payment and outcome, never the amount), `finance.wallet.overdrawn`,
`finance.collection.recorded`, `.opening-balance`, `.undone`, `.held-changed` (the carrier's cash changed while the dialog
was open; the merchant sees the new figures) and `.parcel-end-unknown`, `finance.due.opened`, `finance.due.entry_recorded`,
`finance.delivery.released`, `finance.return_fee.reversed`, `finance.charge.corrected` (ids only).

| Alert | What it means | Do |
|---|---|---|
| `FinanceEventsFailing` (notify) | `consumer` gave up on an event in the last hour, after all its attempts. A money entry of one business may be missing, and will not come by itself. A malformed event is `OutboxDeliveriesParked`. | 1. Find the event in the worker logs: `Outbox delivery <outbox id>:<consumer> of business <business id> failed (<code>)`, or `failed: attempts exhausted` when the worker died in the attempt, is always written when a delivery is given up. Search `finance.event.failed` with that `outboxId` for the cause: `source`, `topic`, `aggregateId` and the error class (`failure`), once per failed attempt. That second line is missing when the attempt failed outside finance's own code: the worker died, the database could not be reached before it began, or the commit failed after it. Then read `lastError` of the delivery (step 3 of [Put a failed delivery back](#put-a-failed-delivery-back)). 2. Fix the cause. 3. [Put the delivery back](#put-a-failed-delivery-back) before the event is 6 days old. This is safe: what was already written is not written again. 4. Check that the delivery ended `done`. Never type the entry by hand in a wallet while its delivery can be put back: the event sent again would then count the money twice. For a stock purchase that can't be put back any more, see the correction of a stock entry above. |

## Stock counts differ

The task `inventory-hold-check` (04:00 UTC, D6110, D6169) compares, for every counted product, the units Vendure holds
(`stock_level.stockAllocated`) with what the open orders hold: per order line the units allocated and not yet sold, and
never more than the line still has to send. An order that is delivered, returned or cancelled holds nothing. A store is
read in one statement, so an order moving meanwhile is no finding. The check repairs nothing.

| Alert | What it means | Do |
|---|---|---|
| `InventoryHoldMismatch` (notify) | The last run found products whose two figures differ (`inventory_hold_mismatch_items`). `allocated` above `owed`: units are kept from sale for nobody. Below: units an order needs can be sold again. | `inventory.hold_mismatch` in the worker logs names business, store and variant with both figures (the first 20 of a store, 100 a run). Run the statement below to see which order it is, then look at what moved it last in its timeline. It is a fault of ours: file it with the ids and both figures. The PR that fixes the cause also carries a reviewed migration that puts the affected rows right, since nothing else does. Do not edit rows by hand, and never adjust the shelf instead. With one worker the alert ends with the first run that finds nothing. The figure is per worker (issue 851): with more, one that found something in an earlier run keeps showing it until it restarts. |
| `InventoryHoldCheckStalled` (notify) | No run succeeded for 26 hours. The gauge still shows the last good run, so a 0 proves nothing. | Worker logs for `Scheduled task inventory-hold-check failed`. `inventory.hold-check-incomplete`: some stores could not be read, `inventory.hold_check_failed` names each (the first 100) with the error class; the others were checked, and their findings are in the logs, but the gauge was not set. `inventory.hold-check-too-long`: it gave up just before its 10 minutes. Another error class: often Postgres away. Without that line, check the scheduler (`SchedulerStalled`, `WorkerAbsent`). The check only reads, so the next run is safe. |
| `InventoryHoldCheckNeverRan` (notify) | No run has ever succeeded, a day after its first night. | As above. |

```sql
SELECT o.id AS "codOrderId", o.status, line.quantity,
  sum(CASE m.type WHEN 'RELEASE' THEN -m.quantity ELSE m.quantity END)
    FILTER (WHERE m.type IN ('ALLOCATION', 'RELEASE', 'SALE')) AS held,
  sum(-m.quantity) FILTER (WHERE m.type IN ('SALE', 'CANCELLATION')) AS sold
FROM order_line line
JOIN cod_order o ON o."orderId" = line."orderId"
JOIN stock_movement m ON m."orderLineId" = line.id
WHERE line."productVariantId" = <variantId>
GROUP BY o.id, o.status, line.id
HAVING sum(CASE m.type WHEN 'RELEASE' THEN -m.quantity ELSE m.quantity END)
  FILTER (WHERE m.type IN ('ALLOCATION', 'RELEASE', 'SALE')) <> 0;
```

A line of a finished order in the answer is the one that kept its hold. When every line is of an open order and right,
`stockAllocated` itself was changed without a movement.

## Costs that fall due

The task `expenses-process-due` (05:00 UTC, 06:00 in Algiers, D6413) books every cost whose `expense."nextDueOn"` has
come: one `expense_entry` a due day and, for a cost paid from a wallet, one `wallet_transaction` on that day. Each cost
has a transaction of its own, so one that fails stops no other. A missed day is made up by the next run, and no run books
a day twice. A suspended business is passed over, which is no failure; its days are made up once it is active again.

| Alert | What it means | Do |
|---|---|---|
| `FinanceExpensesFailing` (notify) | A run of the last 26 hours could not book some costs. The others were booked. | `finance.expense.failed` in the worker logs names `businessId`, `expenseId` and the error class. `finance.wallet-archived` or `finance.wallet-not-found`: the wallet of the cost cannot pay, which archiving refuses while a cost uses it, so it is a fault of ours. Fix the cause and let the next run book what is missing, or run the task by hand in the job screen. Never insert an entry by hand. |
| `FinanceExpensesStalled` (notify) | No run succeeded for 26 hours, also because one cost keeps failing. | `Scheduled task expenses-process-due failed: finance.expenses-not-booked` in the worker logs: as above. Another error class: often Postgres away. Without that line, check the scheduler (`SchedulerStalled`, `WorkerAbsent`). The next run makes up the missed days. |
| `FinanceExpensesNeverRan` (notify) | No run has ever succeeded, a day after its first morning. | As above. |

`finance_expenses_booked_total{schedule,outcome}` counts the days booked and the costs that could not be; the run is the span
`finance.expenses.book_due`, and `finance.expense.booked` names each cost by its id. `finance_corrections_total{kind}` counts
booked costs, salaries and ad spend put right, and rates changed for a past day. Their logs, `finance.expense.corrected` and
`finance.rate.changed_in_past`, hold ids, the currency and the day, never an amount, a name or a note.

## Profit report

Every view (`report`, `health`, `changes`, `products`, `wilayas`, `ads`) is worked out from the orders and entries of its
range when it is opened; nothing is stored. The target is 3 s (D6403). `profit_reports_total{view,outcome}` counts them,
`refused` being a wrong request or a fourth view of one business at the same time (429), `too-large` a range stopped after
20 s (below), and `profit_report_duration_seconds{view}` times the answered ones; each is a span
`profit.report`. A view that failed is `profit.report.failed` in the api logs, with `view`, `businessId` and the error class;
many of them also raise `ApiServerErrorRate`.

**A merchant reads "This period holds too many orders to work out at once".** A statement of the view took over 20 s
(D6452) and Postgres stopped it: `profit.report.too-large` in the api logs, with `view` and `businessId`. Nothing is
broken and no figure is wrong. Tell them to choose a shorter period, a quarter or a month instead of the year, and to
add the profits of the parts up; asking again for the same one ends the same way. 100 000 orders in the period took 9 s
when measured, so with far fewer the database was busy or a statement lost its plan: follow `ProfitReportSlow` from step
2. **"Too many requests"** (429) on these pages: the business already has three views being worked out, or the member
asked 60 times in a minute. Both pass by themselves within seconds.

| Alert | What it means | Do |
|---|---|---|
| `ProfitReportSlow` (notify) | Over the last 6 hours more than one answer in twenty of `view` took over 3 s, among at least 20. The figures are right, only late. | 1. `profit.report.slow` in the api logs names `businessId`, `view` and `seconds`. 2. Many businesses at once: the database is busy, so look at the Postgres panels of the dashboard "Data tier" and its alerts first. 3. One business: count the orders of the range it asks for, a year at most (below). Only these make a report slow; older orders do not (300 000 of them changed no time, D6447). Far over 30 000 is more than the target was set for: note the count and the seconds in an issue, since a faster report then needs stored daily totals (D6403), which is a decision, not a repair. 4. Fewer orders than that: a statement lost its plan and reads the whole history. Check that the indexes `cod_order_collected_day`, `cod_order_lost_day`, `cod_order_ad` and `return_record_processed_day` are there and valid (below), run `ANALYZE` on `cod_order`, `cod_order_item`, `parcel_end`, `return_record` and `goods_move`, and compare with the alert's start whether a deploy or a migration came just before. |

```sql
SELECT count(*) FROM cod_order WHERE "businessId" = <businessId> AND "createdAt" >= '<from>' AND "createdAt" < '<to>';
SELECT indexrelid::regclass AS index, indisvalid FROM pg_index
WHERE indexrelid::regclass::text IN
  ('cod_order_collected_day', 'cod_order_lost_day', 'cod_order_ad', 'return_record_processed_day');
```

## Vendure's own order and stock operations

Nobody, a superadmin included, changes an order, its payments or its shipments, or counted stock, through Vendure's own
Admin API or pages (issues 782 and 803): they skip our stock locks, our read model and our events. The server answers
with an `order-ops.vendure-*-refused` code and a message, in Arabic or English, that names our own way. The list is
`plugins/order-ops/domain/vendure-mutations.ts`; `open-admin-operations.test.ts` fails when a Vendure upgrade brings a
mutation or a stock field nobody has decided on. Reading in the admin still works. Our pages act
only for a signed-in member of the business, so ask the business to do it:

| Refused | Use instead |
|---|---|
| `cancelOrder` | "Cancel order" on the order, in the store's orders list. |
| `transitionOrderToState` | The order's own actions: confirm, schedule, cancel, restore. For a parcel's end: delivered, returned or lost on the Tracking page, and "Correct how it ended" when the end is wrong. |
| `modifyOrder`, `setOrderCustomer`, `setOrderCustomFields` | "Edit" on the order: products, buyer, delivery and custom fields. |
| `createDraftOrder` and every other draft operation except deleting one | "New order" in the store's orders list. |
| `addManualPaymentToOrder`, `settlePayment`, `cancelPayment`, `transitionPaymentToState` | Mark the parcel delivered on the Tracking page: that records the cash. Cancelling the order, or its parcel coming back, ends the payment. |
| `refundOrder`, `settleRefund` | Goods that come back go through Returns. Vendure's refund only writes a row that no page of ours reads; no money moves with it. |
| `addFulfillmentToOrder`, `transitionFulfillmentToState` | "Dispatch" on the order; "Undispatch" on the Tracking page to call the parcel back. |
| `importProducts` | "Import" on the store's products page. |
| `trackInventory`, `stockOnHand`, `stockLevels`, `outOfStockThreshold` and `useGlobalOutOfStockThreshold` of a variant | Count, adjust or stop counting in the store's Inventory; "Accept orders while sold out" on the product. The variant's other fields still save. |
| `trackInventory` and `outOfStockThreshold` of the global settings or a channel | Nothing: counting is decided per product. The languages and the other settings still save. |
| `deleteChannel`, `deleteChannels`, when one of the channels is a store | A store is never deleted: its orders would leave it. A member who may archive stores (`store.stores.archive`) archives it with `archiveStore` in the Admin API; no page offers it yet, platform staff cannot do it for them, and a business's last active store cannot be archived. Closing a whole business has no operation of ours. A channel without a store can be deleted. |
| `createStockLocation`, `deleteStockLocation(s)`, `assignStockLocationsToChannel`, `removeStockLocationsFromChannel` | Nothing: the platform has one location, and creating a store puts it there. |

A variant added in Vendure's admin, or a product copied with its "Duplicate", starts uncounted; count it in Inventory.

## Put a failed delivery back

For a delivery that ended `failed`, once its cause is fixed. The consumer's database effects still happen once. A
`parked` delivery is refused: it cannot succeed. So is one older than 6 days, whose event is about to be deleted.

1. Take the three ids from the worker's log line `Outbox delivery <outbox id>:<consumer> of business <business id> failed`.
   `inventory.sync_failed` and `finance.event.failed` name the outbox and business ids too.
2. `docker compose run --rm --no-deps --entrypoint node migrate apps/server/dist/main-outbox-retry.js <outbox id> <consumer> <business id>`
   (from a checkout: `pnpm --filter @cod/server outbox:retry <outbox id> <consumer> <business id>`). It prints
   `outbox.retry.reopened`, or says why it refused.
3. The `job-reconciler` task queues it within minutes. Check that it ended `done`:
   `docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'`, then
   `SELECT status, attempts, "lastError" FROM outbox_delivery WHERE "outboxId" = <outbox id> AND consumer = '<consumer>';`
4. `failed` again: the cause is still there. For stock, `done` and the units on the order's history end the repair.

## Events relayed while their consumer was missing

An event gets one delivery per consumer that the running version knows, at the moment it is relayed. While a consumer
is missing, because it was removed or renamed by mistake or because of a rollback to a version without it, its events
are relayed without a delivery for it. Nothing fails and nothing is counted, and
[putting failed deliveries back](#put-a-failed-delivery-back) does not reach them: there is no row to put back.

List them with this query, which only reads (open `psql` as in step 3 above). Take the topics from the consumer's
registration (`topics`), and the times from the deploy that took it away to the one that brought it back. Start an hour
early: an event written before the deploy may have been relayed after it. Events are deleted after about 7 days, so
save the list at once.

```sql
SELECT e.id AS "outboxId", e."createdAt", e.topic, e."businessId", e."storeId", e."aggregateId"
  FROM outbox_event e
 WHERE e.topic IN ('<topic>', '<topic>')
   AND e."createdAt" >= '<removal, UTC>' AND e."createdAt" < '<repair, UTC>'
   AND e.status = 'relayed'
   AND NOT EXISTS (
     SELECT 1 FROM outbox_delivery d
      WHERE d."createdAt" = e."createdAt" AND d."outboxId" = e.id AND d.consumer = '<consumer>')
 ORDER BY e."createdAt", e.id;
```

There is no tool to deliver these events yet. Do not insert delivery rows by hand. Keep the list, tell whoever owns the
consumer what did not happen for each event, and repair it with them.

## Order operations

Signals of `plugins/order-ops` (issue 507, P4.S1 and P4.S3): dashboard `Order ops` (`ops/grafana/dashboards/order-ops.json`),
alerts in the `cod-order-ops` group of `ops/alerts/rules.yml`. Metrics carry no business, store, order or phone label;
the api and worker logs are JSON lines with an `event` name, holding codes and class names only: search them by event.

| Alert | What it means | Do |
|---|---|---|
| `OrderReadModelDrift` (notify) | The nightly check (`order-read-model-consistency`, 03:30 UTC) found `cod_order` rows whose status differs from their Vendure order. | The worker logs one `Read model drift` warning per order (first 100) with the two states. A move that committed in Vendure but not in the read model means the process hook failed: check `order_ops.transition` spans and recent deploys, and fix the cause. Nothing repairs the row today: while the two states differ, every move of the order is rolled back with `order-ops.move-conflict`, or refused as an illegal one, and an action asking for the state the row already shows does nothing. Do not edit rows: file an issue with the order ids and both states, and tell the business its order is stuck. The alert stays until a repair exists. |
| `OrderCheckStalled` (notify) | The nightly check (`order-read-model-consistency`) has not succeeded for 26 hours: it stopped, or one of its two steps threw. `OrderReadModelDrift` still shows the last good run. `PackUnitsMismatch` also rings for what a run found that could not read every store; a quiet one proves nothing. | Worker logs for `Scheduled task order-read-model-consistency failed`, with the error class: often a statement or task timeout, or Postgres away. Both steps always run: `order_ops.nightly_check.failed` holds only the class of the error, not which step threw, and `order_ops.pack_units.check_failed` each store whose packs could not be read (first 100); the other stores were checked. Without these lines, check the scheduler (`SchedulerStalled`, `WorkerAbsent`). The check only reads, so the next run is safe. |
| `OrderCheckNeverRan` (notify) | No run has ever succeeded, a day after its first night. | As above. |
| `PackUnitsMismatch` (notify) | The same nightly check found open orders whose Vendure lines for the products of their packs (`isPackContent`) hold other units than the recorded ones (`cod_order_item_component`). The stock held, or the goods sent, may be wrong. An order recorded before packs kept their products has neither and is not counted. | `order_ops.pack_units.mismatch` in the worker logs names each order (first 100). Only `OrderGoodsWriter` writes both, in one transaction, so a finding is a bug or a change made around it: look at the order's history and the last deploy, and fix the cause. Nothing repairs the order: tell the business to check what it packs, and file an issue with the order ids. The alert follows the last check, so it ends after the next clean run; with several workers, a worker that found some reports them until it checks again or restarts. |
| `OrderEditRefusalSpike` (notify) | Over 30 % of edits refused or failed for 5 min (a stale total, `stale_409`, is not counted). | On the dashboard, "Edits by outcome" names the refusal code. `order-ops.edit-payment-locked`, `order-not-editable`: a state or payment rule, usually a real order state. `edit-variant-unavailable`, `order-out-of-stock`: stock or catalogue. `error` outcomes are `order_ops.edit.failed` lines with the error class: check Postgres and the pricing engine. |
| `DashboardOrderRefusalSpike` (notify) | Over 30 % of dashboard creates and duplicates refused or failed for 5 min. | Same as edits, from `order_ops.placement.refused` / `.failed`. `order-total-changed` after a price change is normal; `idempotency-*` codes point at a client resending with another body. |
| `PreConfirmCheckFailing` (notify) | A registered pre-confirm check threw: confirms are blocked until it stops. | The `order_ops.pre_confirm.failed` line names the check id and the error class. Fix or roll back the plugin that registers it. |

Duplicate merges (P4.S5b, no alert): panel "Duplicate merges per minute by outcome" counts `order_ops_merges_total{outcome}`. `refused:order-ops.order-merge-no-twin` / `order-merge-not-pending` mean the twin moved or was merged first, normal; `stale_409` and `refused:order-ops.move-conflict` are a lost race the agent retries; `error` is an `order_ops.merge.failed` line with the error class: check Postgres and stock. A rise in refusals is a reason to add an alert.

## Spam protection

Signals of `plugins/spam` (issue 507): dashboard `Order ops` (`ops/grafana/dashboards/order-ops.json`), alerts in the
`cod-spam` group of `ops/alerts/rules.yml`. Metrics carry no business, store, rule or phone label; the api logs do,
as ids only: search the JSON `event` names below to find whose store is affected.

| Alert | What it means | Do |
|---|---|---|
| `SpamHoldRateSpike` (page, daytime) | Over 30 % of submits held for 30 min with traffic: real buyers may be held. | On the dashboard, find the reason that rose in "Hold reasons". `RULE`: a merchant rule; the recent holds' reasons (`intake_hold`) name its id and store, so ask that merchant to fix or switch it off. `JUNK_PHONE`, `DEVICE_VELOCITY`, `PHONE_VELOCITY`: a recent deploy changed a built-in check, roll back. `RATE_LIMIT_*`, `TURNSTILE_FAILED`: a flood or a Turnstile outage, check Cloudflare. Held orders stay 30 days; merchants release them with "Not spam". The 30 % line is a first guess: tune it to the measured normal share. |
| `SpamVelocityStoreDown` (notify) | Over 10 % of submits weighed without device and phone velocity (`spam.velocity.unavailable`). Orders still flow; velocity holds are off. | Check Valkey (`/readyz`, `ValkeyMemory*`) and its latency: the gate waits 250 ms at most. Recovers by itself once Valkey answers. |
| `SpamRulesReadFailing` (notify) | Stores' rules unread for 15 min (`spam.rules.unavailable`, with `errorClass`): submits are weighed without them. | Check Postgres and the api logs. A single store's rows that no longer read are `spam.rules.invalid_row` (skipped, not an outage): the merchant sees them flagged and deletes them. |
| `SpamReleaseFailures` (notify) | "Not spam" threw more than twice in 15 min (`spam.release.failed`, with `holdId` and `errorClass`). A 404 or 409 is not a failure. | Find the error in Sentry by time; the hold stays held, so nothing is lost. |
| `SpamTasksStalled` (notify) | `spam-daily-summary` (every 15 min) or `intake-hold-purge` (daily 04:15 UTC) has not succeeded on time. | Check the worker logs for `Scheduled task <id> failed`. A store whose summary fails is `spam.daily_summary.store_failed` and retried at the next run; it never fails the task, so watch the "Daily summaries" panel. |

## Orders list and exports

Signals of the orders list, bulk status change and export in `plugins/order-ops` (P4.S2): panels at the bottom of the
dashboard `Order ops`, alerts in the `cod-order-list` group of `ops/alerts/rules.yml`. Metrics carry no business, store,
order or phone label; the api and worker logs carry the export id, so search the JSON `event` names below. Logs never
hold a search text, phone, name or address.

| Alert | What it means | Do |
|---|---|---|
| `OrderExportFailures` (notify) | More than 3 exports ended `failed` in 30 min (`order-export.failed`, with `errorCode` and `errorClass`). A filter over 20 000 orders is `too_many_rows`, the merchant's, and does not count. | Find `order-export.failed` in the logs and read `errorClass`: a storage error (`S3ServiceException`, `TimeoutError`) means Garage is unreachable or full (see [Garage](#garage): check the bucket and its keys); a database error means Postgres. Then read the export row: `select id, status, "errorCode", "rowCount", "updatedAt" from order_export_job where id = '<exportId>'`. A `running` row older than 30 min is failed `STALLED` by the reconciler, a `queued` one older than 2 min is re-enqueued. |
| `OrderListSlow` (notify) | The p95 of list and tab-count reads has been over 300 ms for 15 min. | On the dashboard, see whether `list` or `counts` and `all` or `assigned` rose. Take the slow filter from a merchant report or the api's slow-query log, run `EXPLAIN (ANALYZE, BUFFERS)` on it (the P4.S2 evidence folder `docs/evidence/P4.S2/explain/` holds the expected plans), and look for a seq scan on `cod_order`: a missing index after a migration, or stale statistics (`ANALYZE cod_order`). Check Postgres load before blaming the query. |

Re-running an export: the dashboard's "Export" button starts a new one with the same filters, so ask the merchant to
repeat it. A `failed` row is never retried by hand; a queued one lost by a crashed worker stays `queued` until the
reconciler re-enqueues it (2 min). `order-export.queued`, `order-export.done` and `order-export.failed` are the events
of one export's life; the `order-bulk.done` and `order-list.refused` events carry counts and a refusal code only.

## Order distribution

Signals of `plugins/distribution` (P4.S4): the "Order distribution" row at the bottom of the dashboard `Order ops`,
alerts in the `cod-distribution` group of `ops/alerts/rules.yml`. Metrics (`distribution_*`) carry no business, store,
order or member label; the worker and api logs carry the order id and, for a failed reclaim, the business id. Events:
`distribution.assigned`, `.unassigned-left` (with the count of members passed over per reason), `.reclaimed`,
`.flagged`, `.reclaim.failed`, `.manual-assign.failed` and `.settings.invalid`; none holds a name, phone or address.

| Alert | What it means | Do |
|---|---|---|
| `DistributionReclaimStalled` (notify) | The `distribution-reclaim` task (every 5 min, all businesses) has not succeeded for 15 min, so stale orders are neither handed on nor flagged. It runs whatever the settings, so a business with reclaim off cannot cause it. | Check the worker is up (`WorkerAbsent`), then the worker logs for `Scheduled task distribution-reclaim failed` and `distribution.reclaim.failed` (`errorClass`, `code`): a database error means Postgres, a tenancy error the business directory. One failing business is logged and does not fail the task; the task fails only when the business list itself cannot be read. A stuck lock clears when its timeout (4 min) passes. The run is safe to repeat: the clock is recomputed from the data. |
| `DistributionReclaimFailing` (notify) | More than 3 businesses or orders failed in reclaim runs within 30 min (`distribution_reclaims_total{outcome="failed"}`), while the task itself may still succeed: their stale orders are neither handed on nor flagged. A business whose settings no longer parse is skipped and counted in `distribution_settings_invalid_total`, never here. | Read the `distribution.reclaim.failed` lines: `codOrderId` null is a whole business (its settings or members could not be read), otherwise one order; `errorClass` and `code` name the fault. A database or lock error that repeats means Postgres; one class on every order is a code fault to fix forward. The run retries every 5 min by itself. |
| `DistributionFlaggedRising` (notify) | More than 20 orders used up their hops in an hour (`distribution_reclaims_total{outcome="flagged"}`). | On the dashboard, see which outcomes rose and whether `none eligible` and member skips by `paused` or `at-limit` rose too: a team that is away or full. The `distribution.flagged` lines give the order and store ids; the merchant's manager is told by the P7.S3 notice. A rule that sends orders to people who cannot take them shows as `skips`; ask the merchant to review "Order distribution" in the dashboard. The 20 per hour line is a first guess: tune it to the measured normal. |

Other signals worth a look when a merchant reports "orders are not assigned": `distribution_none_eligible_total` (nobody could
take it, orders stay unassigned for the manager), `distribution_settings_invalid_total` (the stored settings no longer
parse after a limit changed; the merchant's next save replaces them; the order stays unassigned) and the p95 of
`distribution_assign_duration_seconds` (order placed to assignee written; a tail beyond a minute means the outbox
consumer is behind, see `OutboxLag`).

## Customers

Signals of `plugins/customers` (P4.S7): panels at the bottom of dashboard `Order ops`, alerts in the `cod-customers`
group of `ops/alerts/rules.yml`. Metrics carry outcomes only; the logs carry ids (business, customer, outbox, order),
never a phone, name or address. The customers table is a projection: the ban itself lives in spam (`spam_block`), so
a stale projection never lets a banned buyer order.

| Alert | What it means | Do |
|---|---|---|
| `CustomersProjectionFailing` (notify) | More than 5 projection deliveries threw in 15 min, for 15 min (`customers.projection.failed`, with `outboxId`, `topic`, `attempt`, `errorClass`). Lists and records go stale; the outbox retries each delivery. | Check Postgres (lock timeouts on `cod_customer`, pool) and the error class in Sentry. Once fixed, the retries catch up; anything parked (`customers.projection.parked`) or exhausted is repaired by the nightly rebuild, or run the `customers-rebuild` task by hand. |
| `CustomersBlockCancelsFailing` (notify) | A block with "also cancel unshipped orders" could not cancel some orders (`customers.block.cancel_failed`, with `codOrderId` and `errorClass`). The ban stands. | Find the orders by id; tell the merchant to cancel them from the order page before they ship (an order that moved on is not cancellable, which is expected). |
| `CustomersBlockAuditLost` (notify) | A block or unblock committed but its activity row failed three times (`customers.block.audit_failed`, with `businessId`, `customerId`, `action`, reason and counts). The ban or unban stands. | Check the database health at that time; tell the merchant what changed. Who did it is in the request's access log at the same time. |
| `CustomersRebuildStalled` (notify) | The nightly `customers-rebuild` (02:30 UTC) has not succeeded for over 50 h. Counts drift from orders (edited phones, parked events). | Check the worker logs for `Scheduled task customers-rebuild failed` and `customers.rebuild.failed` (per business, `businessId`, `errorClass`); a single business failing does not fail the run (`customers_rebuild_businesses_total{outcome}` counts them). A platform too big for one run stops after 50 min and resumes after the last finished business the next night (`customers.rebuild.done` says `stopped: true`). |
| `CustomersRebuildNeverFinishes` (notify) | Three or more nightly `customers-rebuild` runs in four days stopped at their 50 min budget and none reached the last business (`customers_rebuild_runs_total{outcome=stopped|complete}`). The businesses after the stop are not reconciled; the events keep counts current. | Usually Valkey lost the place (the run restarts from the first business each night): check Valkey and the key `{APP_ENV}:customers-rebuild:cursor`. Otherwise one business or the platform outgrew the budget: raise `CUSTOMER_REBUILD_BUDGET_MS` and the task timeout together, or shard the rebuild per business (D4931). |
