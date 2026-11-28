# Point-in-time restore test (scripts/ops/restore-test.sh, 2026-11-28T11:00Z, commit 370cdb5f)

Synthetic data on the compose project `cod-restoretest`; pgBackRest posix repository on a named volume.

| Step | Result |
|---|---|
| api `GET /readyz` on the source database | 200 `{"status":"ready","checks":{"postgres":{"ok":true,"durationMs":4},"redis":{"ok":true,"durationMs":3},"migrations":{"ok":true,"durationMs":10}}}` |
| stanza-create, check, full backup | 233 s |
| T (database clock between the batches) | `2026-11-28 11:05:39.874717+00` |
| restore to 2026-11-28 11:05:39.874717+00 (fresh data volume), recovery and promotion | 460 s |
| markers after the point-in-time restore (before/after) | 50/0 (wanted 50/0) |
| api `GET /readyz` on the point-in-time restore | 200 `{"status":"ready","checks":{"postgres":{"ok":true,"durationMs":5},"redis":{"ok":true,"durationMs":4},"migrations":{"ok":true,"durationMs":33}}}` |
| restore to latest (fresh data volume), recovery and promotion | 275 s |
| markers after the latest restore (before/after) | 50/30 (wanted 50/30) |
| api `GET /readyz` on the latest restore | 200 `{"status":"ready","checks":{"postgres":{"ok":true,"durationMs":3},"redis":{"ok":true,"durationMs":2},"migrations":{"ok":true,"durationMs":12}}}` |

```text
stanza: cod
    status: ok
    cipher: none

    db (current)
        wal archive min/max (17): 000000010000000000000001/000000010000000000000007

        full backup: 20261128-110144F
            timestamp start/stop: 2026-11-28 11:01:44+00 / 2026-11-28 11:05:34+00
            wal start/stop: 000000010000000000000003 / 000000010000000000000005
            database size: 38.1MB, database backup size: 38.1MB
            repo1: backup set size: 4MB, backup size: 4MB
```
