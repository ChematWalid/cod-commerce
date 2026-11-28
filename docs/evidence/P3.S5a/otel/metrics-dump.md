# P3.S5a: OpenTelemetry metrics dump (collector debug exporter)

Recorded 2026-11-28T11:31Z by `scripts/evidence/P3.S5a-otel.sh` from the live collector of
docker-compose.yml (project `cod-p3s5a-otel`, ops profile). Synthetic data only.

## Platform gauges (over OTLP from the observability preload)

The resource and the `cod-platform` scope of the export, as the debug exporter printed them.

```text
```

## Valkey and Postgres receivers (metric names seen)

```text
Name: postgresql.backends
Name: postgresql.bgwriter.buffers.allocated
Name: postgresql.bgwriter.buffers.writes
Name: postgresql.bgwriter.checkpoint.count
Name: postgresql.bgwriter.duration
Name: postgresql.bgwriter.maxwritten
Name: postgresql.commits
Name: postgresql.connection.max
Name: postgresql.database.count
Name: postgresql.db_size
Name: postgresql.rollbacks
Name: postgresql.table.count
Name: redis.clients.blocked
Name: redis.clients.connected
Name: redis.clients.max_input_buffer
Name: redis.clients.max_output_buffer
Name: redis.commands
Name: redis.commands.processed
Name: redis.connections.received
Name: redis.connections.rejected
Name: redis.cpu.time
Name: redis.keys.evicted
Name: redis.keys.expired
Name: redis.keyspace.hits
Name: redis.keyspace.misses
Name: redis.latest_fork
Name: redis.maxmemory
Name: redis.memory.fragmentation_ratio
Name: redis.memory.lua
Name: redis.memory.peak
Name: redis.memory.rss
Name: redis.memory.used
Name: redis.net.input
Name: redis.net.output
Name: redis.rdb.changes_since_last_save
Name: redis.replication.backlog_first_byte_offset
Name: redis.replication.offset
Name: redis.slaves.connected
Name: redis.uptime
```
