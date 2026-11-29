# Local chaos checks (scripts/ops/chaos-local.sh, 2026-11-28T11:39Z, commit 370cdb5f)

Compose project `cod-chaos` with the role image `cod-platform:image-check` and the ops profile (collector debug
exporter). Synthetic data: the demo seed and 5 probe products. Readiness bodies hold fixed reason
codes only. What the results mean and what follows from them: `docs/ops/chaos-local.md`.

## Results

| Check | Expected | Observed | Result |
|---|---|---|---|
| Warmed storefront pages with Valkey stopped | 200 | 6 pages, all 200 (details) | PASS |
| api /readyz with Valkey stopped | 503, redis check not ok | 503: {"status":"not_ready","checks":{"postgres":{"ok":true,"durationMs":1},"redis":{"ok":false,"durationMs":0,"error":"platform-health.probe-failed"},"migrations":{"ok":true,"durationMs":0}}} | PASS |
| storefront /readyz with Valkey stopped | 200, redis check not ok | 200: {"status":"ready","checks":{"redis":{"ok":false,"durationMs":0,"reason":"cache_unreachable"}}} | PASS |
| api /readyz after Valkey is back | 200 within 60 s, no restart | 200 after 10 s, restarts 0 | PASS |
| Outbox pending with the worker stopped | grows by >= 5 | 0 -> 5 | PASS |
| outbox_pending gauge while the worker is stopped | shows the backlog | no point (the worker exports it) | FAIL |
| Outbox drained after the worker is back | 0 pending within 60 s | 0 after 1 s | PASS |
| api after terminating every Postgres connection | Admin API read and /readyz ok again, no restart | first ok after 0 s, 0 failed probes in 40 s, restarts 0 | PASS |

## Details

### 1. Valkey stopped

| Request (Host `demo.localhost`) | Valkey up: status, s, x-nextjs-cache | Valkey stopped: status, s, x-nextjs-cache |
|---|---|---|
| `GET /` | 200 0.040202 - | 200 0.134911 - |
| `GET /product/%D8%B9%D8%B7%D8%B1-%D8%A7%D9%84%D8%B9%D9%88%D8%AF-%D8%A7%D9%84%D8%AA%D8%AC%D8%B1%D9%8A%D8%A8%D9%8A` | 200 0.043919 - | 200 0.181559 - |
| `GET /product/%D9%88%D8%B3%D8%A7%D8%AF%D8%A9-%D9%85%D8%B7%D8%B1%D8%B2%D8%A9-%D8%AA%D8%AC%D8%B1%D9%8A%D8%A8%D9%8A%D8%A9` | 200 0.046639 - | 200 0.183866 - |
| `GET /product/%D9%85%D8%B5%D8%A8%D8%A7%D8%AD-%D9%85%D9%83%D8%AA%D8%A8-%D8%AA%D8%AC%D8%B1%D9%8A%D8%A8%D9%8A` | 200 0.042047 - | 200 0.207099 - |
| `GET /product/%D8%B5%D9%86%D8%AF%D9%84-%D8%AC%D9%84%D8%AF%D9%8A-%D8%AA%D8%AC%D8%B1%D9%8A%D8%A8%D9%8A` | 200 0.038553 - | 200 0.193079 - |
| `GET /product/%D9%81%D8%B3%D8%AA%D8%A7%D9%86-%D8%B5%D9%8A%D9%81%D9%8A-%D8%AA%D8%AC%D8%B1%D9%8A%D8%A8%D9%8A` | 200 0.039939 - | 200 0.217218 - |
| `GET /search?q=chaos` | not warmed | 200 1.130689 - |

`GET 53100/readyz` with Valkey stopped: 503
```json
{"status":"not_ready","checks":{"postgres":{"ok":true,"durationMs":1},"redis":{"ok":false,"durationMs":0,"error":"platform-health.probe-failed"},"migrations":{"ok":true,"durationMs":0}}}
```

`GET 53020/readyz` with Valkey stopped: 503
```json
{"status":"not_ready","checks":{"postgres":{"ok":true,"durationMs":1},"redis":{"ok":false,"durationMs":0,"error":"platform-health.probe-failed"},"migrations":{"ok":true,"durationMs":0}}}
```

`GET 53001/readyz` with Valkey stopped: 200
```json
{"status":"ready","checks":{"redis":{"ok":false,"durationMs":0,"reason":"cache_unreachable"}}}
```

`GET 53001/api/readyz` with Valkey stopped: 503
```json
{"status":"not_ready","checks":{"storefront":{"ok":true,"durationMs":0},"api":{"ok":false,"durationMs":3,"reason":"api_not_ready"}}}
```

### 2. Worker stopped

outbox_pending points before the stop (collector, `timestamp value`): 2026-11-28T11:34:29.001 0.000000
Pending outbox events (SQL, the gauge's own query): before the stop 0; after 5 products with the worker stopped: 0s: 5; 15s: 5; 30s: 5; 

outbox_pending points after the restart: 2026-11-28T11:37:50.67 0.000000;2026-11-28T11:38:50.669 0.000000

### 3. Every Postgres client connection terminated

Terminated 17 client backends. Probes (Admin API read / api `/readyz`), one per second: 0s ok/200; 1s ok/200; 2s ok/200; 3s ok/200; 5s ok/200; 6s ok/200; 7s ok/200; 8s ok/200; 9s ok/200; 10s ok/200; 12s ok/200; 13s ok/200; 14s ok/200; 15s ok/200; 16s ok/200; 17s ok/200; 19s ok/200; 20s ok/200; 21s ok/200; 22s ok/200; 23s ok/200; 24s ok/200; 26s ok/200; 27s ok/200; 28s ok/200; 29s ok/200; 30s ok/200; 31s ok/200; 33s ok/200; 34s ok/200; 35s ok/200; 36s ok/200; 37s ok/200; 39s ok/200; 

