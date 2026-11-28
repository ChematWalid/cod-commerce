# P3.S5b: what needs you (accounts, secrets, manual steps)

> **Deferred out of P3 to [#313](https://github.com/ChematWalid/cod-commerce/issues/313) "Staging: real deploy of
> P3.S5b"** (user, 2026-11-28; D3524). Everything on this page needs an account, a secret, the VPS or the provider
> trial, so none of it happens in P3. **P3.S5b is local-only work**: it builds and checks what runs without an account
> (for example the node exporter role, the Turnstile wiring in the Kamal config, the Playwright smoke over a local
> tunnel), and leaves every box below unticked. Work through this list in #313, after P3, when you are ready to open
> the accounts.

Everything P3.S5a built runs locally without an account. This page lists everything that is left for **you**: an
account to open, a decision to make, a secret to create, or a step that only works against the real server or zone.
It collects what Tasks 2–10 deferred, from `infra/README.md`, `infra/ansible/README.md`, `deploy/README.md`,
`deploy/pgbackrest/README.md`, `ops/README.md`, the decisions D3500–D3523 and the review notes.

Rules for every item:

- You create every secret on your own machine (formats in the root `.env.example`) and store it in your password
  manager and the place named here. Never paste one into chat, an issue, a commit or a CI log. The agent never sees a
  value and never mints one.
- An agent only ever refers to secrets **by name**. The names below are exactly the ones the code reads.
- Tick a box when it is done; P3.S5b starts from the first unticked one.

## 0. Decisions first (multiple choice, yours)

- [ ] **Staging TLS** (D3513): free Universal SSL covers `<root>` and `*.<root>`, not `*.staging.<root>`. Pick:
  (a) a **separate staging zone** (a second cheap domain, `base_domain` = its apex; free), or
  (b) **Advanced Certificate Manager** on the main zone (paid monthly add-on).
- [ ] **Hosting provider** (ADR 0011 Decision 4): the primary Algerian VPS provider and a **second** Algerian provider
  for backups, chosen from the shortlist (ICOSNET, ISSAL, Algérie Télécom, ADEX) after the trial (section 7).
- [ ] **Uptime tool** (ops/README.md shortlist): Grafana Synthetic Monitoring, UptimeRobot or Better Stack for the
  public probe, plus Healthchecks.io (or the chosen tool's heartbeat) for the nightly dump and monthly restore test.
- [ ] **Retention** (D3520): `uploads/` 7 days, `exports/` 30 days, aborted multipart 1 day. An import left
  unconfirmed for more than 7 days then fails at confirm. Keep or change.
- [ ] **Warm-up failure after a deploy**: today `warm-up.sh` exits 1 on any non-200 and the deploy rolls back. Keep
  (strict) or downgrade to a warning.
- [ ] **Custom domains** (D3517): Kamal refuses a host-less TLS route, so Cloudflare for SaaS hostnames need their own
  proxy rule. Decide when the first merchant domain is planned (not blocking staging).

## 1. Cloudflare (zone, tokens, R2)

- [ ] Account, and the platform `.com.dz` zone (plus the staging zone if you chose 0(a)).
- [ ] **OpenTofu API token** (used only on your machine as `CLOUDFLARE_API_TOKEN` for `tofu`), scoped to the staging
  zone and the account:
  - Zone: DNS (edit), Zone Settings (edit), SSL and Certificates (edit), Zone WAF (edit), Cache Rules (edit),
    Transform Rules (edit), Bot Management (edit);
  - Account: Turnstile (edit), Workers R2 Storage (edit).
- [ ] **Cache-purge token** for the app (the `staging` environment secret `CLOUDFLARE_API_TOKEN`, read by the
  `CdnPurgePort` adapter): Zone → Cache Purge → Purge, on the staging zone **only**. Never reuse the OpenTofu token.
  Its zone id goes in the variable `STAGING_CLOUDFLARE_ZONE_ID`.
- [ ] **State bucket**: create the private R2 bucket `cod-tofu-state` by hand (never public, no custom domain), and an
  R2 API token with Object Read & Write on that bucket only. On your machine it is `AWS_ACCESS_KEY_ID` /
  `AWS_SECRET_ACCESS_KEY`; fill `infra/envs/staging/backend.hcl` from `backend.hcl.example`.
- [ ] **State passphrase**: at least 32 characters, in your password manager; `TF_VAR_state_encryption_passphrase`.
- [ ] **Assets upload token**: an R2 API token with Object Read & Write on `assets-staging` only (the bucket OpenTofu
  creates). Repository secrets `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.
- [ ] Before the first `tofu apply`: if the zone already has a ruleset entry point made in the dashboard (WAF custom
  rules, cache rules, transform rules, rate limiting), import it or delete it, or the apply fails.
- [ ] First `tofu plan` / `apply` (infra/README.md "First apply"). Apply `ssl = strict` only together with, or after,
  the Origin CA certificate on kamal-proxy (section 4), or every proxied host breaks.
- [ ] Move the two secrets the state holds straight into GitHub (never onto the terminal or a repo file): the origin
  key → `ORIGIN_CA_PRIVATE_KEY_PEM`, the certificate → `ORIGIN_CA_CERTIFICATE_PEM`, the Turnstile secret → see 4.
  `origin_certificate_pem` is a module output not re-exported at the root: read it from state like the key.
- [ ] Confirm on the first plan/apply that the Free plan accepts: `url_decode(…, "r")` (WAF), `status_code_ttl`
  (cache rules), `starts_with` (rate limit), `http.response.headers.names` and `any(lower(…)[*] == …)` (the
  Referrer-Policy transform), and `cloudflare_bot_management` on a Free zone. A refusal is recorded as a decision row.
- [ ] `tofu providers lock -platform=linux_amd64 -platform=darwin_arm64` if you run OpenTofu on a Mac.

## 2. GitHub (environment, secrets, variables, registry)

- [ ] Create the **`staging` environment**. Protection: deployment branches limited to `main` and `phase/*`, and a
  required reviewer. Reason: `deploy-staging.yml` can be dispatched with any 40-hex SHA and runs that commit's script
  with every staging secret (Task 8 review). On a private repository, check that your plan offers these protection
  rules; if it does not, say so and P3.S5b adds an ancestry check (`git merge-base --is-ancestor`) instead.
- [ ] **Repository variables** (the image job has no environment, D3521): `STAGING_ENABLED=true` (the switch; absent =
  every staging job skips with a notice), `STOREFRONT_ASSET_PREFIX` (e.g. `https://cdn.<base>/sf`; the image build arg),
  `R2_ASSETS_BUCKET` (`assets-staging`).
- [ ] **Repository secrets**: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (section 1).
- [ ] **`staging` environment variables**: `KAMAL_REGISTRY_USERNAME`, `STAGING_HOST` (the VPS address),
  `STAGING_BASE_DOMAIN`, `STAGING_S3_PUBLIC_ENDPOINT`, `STAGING_SMTP_HOST`, `STAGING_SMTP_PORT`, `STAGING_SMTP_FROM`,
  `STAGING_SSH_KNOWN_HOSTS` (the server's host key line, checked against the provider console, never trust-on-first-
  use), `STAGING_SMOKE_HOSTS` (synthetic store hosts only), and optional, blank = off:
  `STAGING_OTEL_EXPORTER_OTLP_ENDPOINT`, `STAGING_SENTRY_DSN`, `STAGING_STOREFRONT_SENTRY_DSN`,
  `STAGING_CLOUDFLARE_ZONE_ID`, `STOREFRONT_ASSET_PREFIX` (same value as the repository variable).
- [ ] **`staging` environment secrets** (exactly `.kamal/secrets.example` plus the SSH key):
  `STAGING_SSH_PRIVATE_KEY`, `KAMAL_REGISTRY_PASSWORD`, `ORIGIN_CA_CERTIFICATE_PEM`, `ORIGIN_CA_PRIVATE_KEY_PEM`,
  `DATABASE_URL`, `DATABASE_URL_DIRECT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `COOKIE_SECRET`, `AUTH_TOKEN_SECRET`,
  `SUPERADMIN_PASSWORD`, `INTERNAL_HMAC_KEYS`, `INTERNAL_HMAC_ACTIVE_KID`, `TENANT_SECRET_KEKS`,
  `TENANT_SECRET_ACTIVE_KID`, `QUOTE_HMAC_KEYS`, `QUOTE_HMAC_ACTIVE_KID`, `SMTP_USERNAME`, `SMTP_PASSWORD`,
  `CLOUDFLARE_API_TOKEN` (the purge token), `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`.
- [ ] **Registry**: images are pushed by the job's `GITHUB_TOKEN` (`packages: write`), no secret needed. The server
  pulls with `KAMAL_REGISTRY_USERNAME` + `KAMAL_REGISTRY_PASSWORD` = a **classic** personal access token with
  `read:packages` only (GHCR does not take fine-grained tokens for pulls). Check the package's visibility after the
  first push.
- [ ] Know this: **`workflow_run` and `schedule` fire only from the default branch.** The image → deploy chain and the
  monthly `restore-test.yml` do nothing until P3 reaches `main`; before that, deploy by `workflow_dispatch` with the
  SHA. The cross-run artifact download (D3523) is first exercised then too.

## 3. The server (VPS order, Ansible)

- [ ] Order the staging VPS at the chosen provider: Debian 12, at least 4 GB RAM (idle RSS measured locally: api
  ~390 MiB, worker ~300 MiB, plus Postgres, PgBouncer, Valkey, Garage and the collector; 4 GB is tight), IPv4 (IPv6 if
  offered), snapshots if offered. Ask the provider: their **ARPCE cloud authorisation number**, **DZD invoicing** and
  the payment method (CIB/EDAHABIA or transfer), the data-centre location, and whether they offer S3-compatible
  storage (for the second-provider role).
- [ ] Your **operator SSH public keys** → `infra/ansible/group_vars/staging/vars.yml` (`operator_ssh_public_keys`),
  and a separate **deploy key** pair: public half on the server for `cod`, private half → `STAGING_SSH_PRIVATE_KEY`.
- [ ] `inventory/staging.yml` from the example, `ansible_user: root` for the first run only.
- [ ] **Ansible Vault** `group_vars/staging/vault.yml` from the example, then encrypt it; you keep the vault password:
  `vault_postgres_password`, `vault_garage_rpc_secret`, `vault_garage_admin_token`, `vault_s3_access_key`,
  `vault_s3_secret_key`, plus (section 5) the pgBackRest repo1 values.
- [ ] Run the play (infra/ansible/README.md "First run"), keep a second SSH session open, then set `ansible_user: cod`.
- [ ] Check on the real host what the container run could not: ufw, sysctl, swap, sshd restart,
  `cod-edge-firewall.service`, `iptables -S DOCKER-USER` (iptables-nft on Debian 12) and a probe from a
  non-Cloudflare address. SSH is rate-limited (6 new connections per 30 s); Kamal's parallel sessions may hit it.
- [ ] Node exporter for host metrics (not built yet; P3.S5b adds it to Ansible).

## 4. Kamal deploy

- [ ] One-time proxy aliases before the first `kamal setup` (deploy/README.md):
  `kamal proxy boot_config set -d staging --docker-options network-alias=api.internal network-alias=storefront.internal`.
- [ ] Origin CA certificate on kamal-proxy (the two `ORIGIN_CA_*` secrets), then Cloudflare Full (strict).
- [ ] **Turnstile is not wired into the Kamal config yet**: `TURNSTILE_ENABLED`, `TURNSTILE_SECRET_KEY` and
  `TURNSTILE_CHALLENGE_URL` (`.env.example`) are in neither `config/deploy.yml` nor `.kamal/secrets.example`. Staging
  runs with Turnstile off until P3.S5b adds them; the secret then comes from the state (section 1).
- [ ] First `kamal setup -d staging --skip-push --version=<sha>` by dispatch; smoke + warm-up.
- [ ] Verify on the server: kamal-proxy prefers an exact host (`app.`, `api.`) over `*.<base>`; a container joins both
  `kamal` and `cod_default`; `TRUSTED_PROXY_HOPS=1` is right; `kamal app version --primary --quiet` parses as
  `deploy-staging.sh` expects.
- [ ] Only after the firewall lockdown is live: `STOREFRONT_TRUST_EDGE_IP=true` stays as configured (D3226 d).

## 5. Backups (second provider, gpg, Garage keys)

- [ ] **pgBackRest repo1**: an S3-compatible bucket at the second Algerian provider, with credentials limited to it
  (immutability comes from that provider's controls: Garage has no object lock). Vault values for
  `PGBACKREST_REPO1_S3_KEY`, `PGBACKREST_REPO1_S3_KEY_SECRET`, `PGBACKREST_REPO1_CIPHER_PASS`. The postgres service
  must pass these three into the container (`environment:` or `env_file`): compose reads `.env` only to substitute
  variables, and `archive_command` runs with the postmaster's environment.
- [ ] Fill `deploy/pgbackrest/pgbackrest.conf.example` for the node (Ansible), then `stanza-create` once **right
  after** the first start with archiving on: until then every archive-push fails and WAL piles up in `pg_wal`.
- [ ] **Nightly logical dump**: a second bucket (or prefix) at the second provider: `DUMP_S3_ENDPOINT`,
  `DUMP_S3_BUCKET`, `DUMP_S3_REGION`, `DUMP_S3_ACCESS_KEY`, `DUMP_S3_SECRET_KEY`. A **gpg key pair you create
  offline**; import only the public key on the node once; `DUMP_GPG_RECIPIENT` = its fingerprint. Cron entry.
- [ ] **Garage per-role keys** on the node (`garage key create`, `garage bucket allow`): one key for the app's private
  bucket (→ `S3_ACCESS_KEY` / `S3_SECRET_KEY`), none shared with backups. Then `scripts/ops/garage-lifecycle.sh`.
- [ ] The real-backup restore drill runs on an Algerian host (cron + runbook), never on a GitHub runner (D3507).

## 6. Observability (Grafana Cloud, Sentry, uptime)

- [ ] **Grafana Cloud** Free stack, EU region. An access policy token with `metrics:write`, `logs:write`,
  `traces:write` for the node collector: `GRAFANA_OTLP_ENDPOINT`, `GRAFANA_OTLP_AUTH` (delivered by Ansible with
  `otel/collector.grafana.yaml`). The collector also needs `COLLECTOR_API_READYZ_URL`, `COLLECTOR_WORKER_READYZ_URL`,
  `COLLECTOR_STOREFRONT_READYZ_URL` (the node-internal `/readyz` of each role).
- [ ] A second token with `rules:write` for `mimirtool rules load` (pin a `grafana/mimirtool` image in
  `scripts/ops/tool.sh` first), dashboards import (ops/README.md), contact points: a Telegram bot token and chat id for
  paging, an email or channel for notifications. Confirm `postgresql_backends`, `postgresql_commits_total`,
  `postgresql_db_size_bytes` exist after the first import.
- [ ] **Sentry** (EU): two projects, server and storefront; their DSNs in `STAGING_SENTRY_DSN` and
  `STAGING_STOREFRONT_SENTRY_DSN`. Cloudflare Web Analytics on the staging zone.
- [ ] The uptime tool account (decision 0) with probes on `/api/readyz` of a store host and one store page.

## 7. Provider trial and spikes (calendar time)

- [ ] **Provider trial** (P3 brief step 0): one-month trial VPSs at 2–4 shortlisted providers; CPU steal, disk fsync
  (pgbench) and RTT; results and choice in `docs/ops/provider-selection.md`.
- [ ] **Spike G**: RTT from Djezzy, Mobilis, Ooredoo and Algérie Télécom fixed lines to the shortlisted providers and
  the Cloudflare PoPs (test SIMs or probes). Must close before P10.S3.
- [ ] **Spike F (f)/(g)** on the staging zone (ADR 0006): (f) a cached store page is stored by Cloudflare with the
  TTL from `Cloudflare-CDN-Cache-Control`; (g) two requests differing only by `fbclid` share one edge entry. A failure
  of (g) selects the Transform Rule / Worker branch of ADR 0006 Decision 4.
- [ ] Pre-production legal items stay parked (ADR 0011 §8: ANPDP declaration, whether we need our own ARPCE
  authorisation, Law 18-05), but the provider answers above feed them.
