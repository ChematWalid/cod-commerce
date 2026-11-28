# Evidence for P3.S5a (image, ops code, IaC and observability as code)

Produced by `scripts/evidence/P3.S5a.sh` from live local runs (CLAUDE.md §3a.14), last at commit
`70d47623`. Each step runs on its own compose project; data is synthetic.

| Step | Result | Seconds | Finished (UTC) | Command | Output |
|---|---|---|---|---|---|
| image | PASS | 324 | 2026-11-28T11:00Z | `env IC_SKIP_BUILD=1 bash scripts/ops/image-check.sh` | image-check.md, api/api-readyz.md, sbom/summary.md |
| restore | PASS | 1341 | 2026-11-28T11:22Z | `bash scripts/ops/restore-test.sh` | restore-test.md |
| k6 | PASS | 249 | 2026-11-28T11:26Z | `bash scripts/ops/k6-check.sh` | k6/ |
| otel | PASS | 297 | 2026-11-28T11:31Z | `bash scripts/evidence/P3.S5a-otel.sh` | otel/metrics-dump.md, otel/slow-queries.md |
| scrub | PASS | 32 | 2026-11-28T12:19Z | `bash scripts/ops/otel-scrub-check.sh` | otel/scrub-check.md |
| chaos | FAIL | 559 | 2026-11-28T11:40Z | `bash scripts/ops/chaos-local.sh` | chaos-local.md |

Also in this folder, from their own scripts: `ansible-check.md` (scripts/ops/ansible-check.sh),
`garage-lifecycle.md` (scripts/ops/garage-lifecycle-check.sh).
What the chaos results mean: `docs/ops/chaos-local.md`. Image findings: `docs/ops/image-vulns.md`.
