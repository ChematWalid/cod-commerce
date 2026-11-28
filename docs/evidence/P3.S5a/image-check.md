# Role image check (scripts/ops/image-check.sh, 2026-11-28T10:54Z, commit 370cdb5f)

| Check | Result |
|---|---|
| Image size | 1974 MiB (single-stage baseline `cod-platform:local`: 2300 MiB) |
| ROLE=api user id | 1000 |
| ROLE=worker user id | 1000 |
| ROLE=migrate user id | 1000 |
| ROLE=storefront user id | 1000 |
| Dev dependencies, root node_modules, server src | absent |
| `docker history --no-trunc` secret-like values | none |
| Trivy secret scan | no finding |
| Trivy vulnerabilities | CRITICAL 1, HIGH 34 |
| SBOM | `sbom/summary.md` (2 MiB CycloneDX) |
| RSS api (idle, `docker stats --no-stream`) | 310.1MiB |
| RSS worker (idle, `docker stats --no-stream`) | 207.1MiB |
| RSS storefront (idle, `docker stats --no-stream`) | 110.1MiB |
| `docker compose stop api` | 3542 ms, exit code 0 (limit 30 s) |
| `docker compose stop worker` | 5690 ms, exit code 0 (limit 65 s) |
| `docker compose stop storefront` | 2633 ms, exit code 143 (limit 30 s) |
