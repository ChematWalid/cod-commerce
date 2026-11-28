# P3.S5a: collector scrub check (transform/scrub, live collector)

Recorded 2026-11-28T12:19Z by `scripts/ops/otel-scrub-check.sh` against the collector of
docker-compose.yml (project `cod-p3s5a-scrub`, debug exporter at `detailed`). Synthetic input:

- redis span, `db.statement` = `evalsha 9f1c 1 rl:checkout:<client ip> 10 60`
- valkey span (new conventions), `db.query.text` = `evalsha 7a2b 8 bull:dispatch:wait {"phone":…}`
- postgresql span, `db.statement` with a quoted phone literal
- log record whose message holds a phone number (two forms), an e-mail and a client address

## What the debug exporter printed

```text
Body: Str(order placed for <phone> (<phone>) by <email> from <ip>)
-> db.query.text: Str(evalsha)
-> db.statement: Str(SELECT 1 FROM buyer WHERE phone = '?')
-> db.statement: Str(evalsha)
```

Result: PASS (no client address, phone number or e-mail address reached the exporter).
