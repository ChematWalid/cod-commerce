# P5 monitoring evidence

From `scripts/evidence/P5.monitoring.sh`, image-relevant commit `0ca4496db6f3ff814d4d3b642d22f3a9b51d608c`. Synthetic data. The Grafana loading of every
dashboard is checked by scripts/ops/grafana-check.sh (screens in ../screens/). "empty" is a query with no series or samples; for an alert it means
not firing.

## New series

| Series | Labels | Series count |
| --- | --- | --- |
| `job_run_duration_seconds_bucket` | job, le, queue | 66 |
| `job_run_duration_seconds_count` | job, queue | 6 |
| `job_run_duration_seconds_sum` | job, queue | 6 |
| `job_wait_seconds_bucket` | job, le, queue | 66 |
| `job_wait_seconds_count` | job, queue | 6 |
| `job_wait_seconds_sum` | job, queue | 6 |
| `jobs_runs_total` | job, queue, result | 66 |
| `outbox_deliveries_total` | consumer, job, result | 64 |
| `outbox_delivery_attempts_bucket` | consumer, job, le | 42 |
| `outbox_delivery_attempts_count` | consumer, job | 6 |
| `outbox_delivery_attempts_sum` | consumer, job | 6 |
| `outbox_delivery_duration_seconds_bucket` | consumer, job, le | 66 |
| `outbox_delivery_duration_seconds_count` | consumer, job | 6 |
| `outbox_delivery_duration_seconds_sum` | consumer, job | 6 |
| `outbox_delivery_lag_seconds_bucket` | consumer, job, le | 66 |
| `outbox_delivery_lag_seconds_count` | consumer, job | 6 |
| `outbox_delivery_lag_seconds_sum` | consumer, job | 6 |
| `outbox_events_written_total` | job, topic | 7 |
| `outbox_failed` | job | 1 |
| `outbox_oldest_age_seconds` | job | 1 |
| `outbox_parked` | job | 1 |
| `outbox_pending` | job | 1 |
| `outbox_sweeper_requeued_total` | job | 1 |
| `scheduler_task_duration_seconds_bucket` | job, le, task | 33 |
| `scheduler_task_duration_seconds_count` | job, task | 3 |
| `scheduler_task_duration_seconds_sum` | job, task | 3 |
| `scheduler_task_runs_total` | job, result, task | 80 |

## job.run spans

454 printed, 370 with a link to the adder's span. One as printed:

```
Trace ID       : 5513630e121d97bd4f0d7e1077f8fa55
    Parent ID      : 
    ID             : 4bb28f25999d24c0
    Name           : job.run
    Kind           : Internal
    Start time     : 2026-12-22 19:15:00.444 +0000 UTC
    End time       : 2026-12-22 19:15:00.471703081 +0000 UTC
    Status code    : Unset
    Status message : 
Attributes:
     -> queue: Str(outbox-relay)
     -> attempt: Int(1)
Links:
SpanLink #0
     -> Trace ID: 7c6612be03bc5af7523aac5babc8aff4
     -> ID: 27564ed00413557b
     -> TraceState: 
     -> DroppedAttributesCount: 0
	{"resource": {"service.instance.id": "41301bcd-c6f9-4e44-9be3-5cf51ae12b26", "service.name": "otelcol-contrib", "service.version": "0.135.0"}, "otelcol.component.id": "debug", "otelcol.component.kind": "exporter", "otelcol.signal": "traces"}
```

## Queues dashboard

| Panel | Expression | Result |
| --- | --- | --- |
| Pool jobs by state | `sum by (pool, state) (queue_pool_jobs)` | critical active = 0.00; bulk waiting = 0.00; bulk delayed = 0.00; critical waiting = 0.00 |
| Oldest waiting job per queue | `max by (queue) (queue_oldest_waiting_age_seconds)` | empty |
| Waiting jobs per queue | `sum by (queue) (queue_jobs{state="waiting"})` | empty |
| Active jobs per queue | `sum by (queue) (queue_jobs{state="active"})` | empty |
| Failed jobs (DLQ) per pool | `sum by (pool) (queue_pool_jobs{state="failed"})` | critical = 0.00; bulk = 0.00 |
| Failed jobs per queue | `sum by (queue) (queue_jobs{state="failed"})` | empty |
| Delayed jobs (retries) per queue | `sum by (queue) (queue_jobs{state="delayed"})` | empty |
| Time since each scheduled task last succeeded | `max by (task) (scheduler_task_last_success_age_seconds)` | outbox-sweeper = 42.0; intake-spool-replay = 12.0; visitor-flush = 12.0 |
| Job runs per queue and result | `sum by (queue, result) (rate(jobs_runs_total[5m]))` | catalog-reconcile retry = 0.00; platform-maintenance retry = 0.00; dispatch ok = 0.0294; catalog-effects retry = 0.00 |
| Job run duration p95 | `histogram_quantile(0.95, sum by (le, queue) (rate(job_run_duration_seconds_bucket[5m])))` | catalog-effects = 0.476; outbox-relay = 0.443; storefront-revalidate = 0.00950; integrations = 0.480 |
| Job wait p95 (first run) | `histogram_quantile(0.95, sum by (le, queue) (rate(job_wait_seconds_bucket[5m])))` | outbox-relay = 0.330; catalog-effects = 0.0850; integrations = 0.00950; dispatch = 0.440 |
| Scheduled task runs | `sum by (task, result) (increase(scheduler_task_runs_total[15m]))` | failed collections-reconcile = 0.00; ok tenant-secret-kek-rotation = 0.00; ok partition-maintenance = 0.00; ok clean-sessions = 0.00 |
| Scheduled task duration p95 | `histogram_quantile(0.95, sum by (le, task) (rate(scheduler_task_duration_seconds_bucket[15m])))` | intake-spool-replay = 0.0480; visitor-flush = 0.0828; outbox-sweeper = 0.0480 |
| Breaker openings and closings | `sum by (breaker, to) (increase(breaker_state_changes_total[15m]))` | empty |
| Business semaphore denials | `sum by (queue) (rate(business_semaphore_denials_total[5m]))` | empty |
| Reconciler requeued and exhausted | `sum by (queue) (increase(job_reconciler_requeued_total[15m]))` | empty |
| Reconciler requeued and exhausted | `sum by (queue) (increase(job_reconciler_exhausted_total[15m]))` | empty |
| Outbox deliveries by consumer and result | `sum by (consumer, result) (rate(outbox_deliveries_total[5m]))` | demo-log failed = 0.00; collections-membership failed = 0.00; customers-projection failed = 0.00; storefront-projection retry = 0.00 |
| Outbox delivery lag p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_lag_seconds_bucket[15m])))` | distribution-assign = 0.480; storefront-revalidate = 0.950; collections-membership = 0.480; storefront-projection = 0.950 |
| Outbox delivery duration p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_duration_seconds_bucket[15m])))` | distribution-assign = 0.0900; storefront-revalidate = 0.0950; collections-membership = 0.460; catalog-packs-recompute = 0.0975 |
| Outbox delivery attempts p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_attempts_bucket[15m])))` | collections-membership = 0.950; customers-projection = 0.950; distribution-assign = 0.950; storefront-revalidate = 0.950 |
| Outbox parked and failed (retained) | `max(outbox_parked)` | · = 0.00 |
| Outbox parked and failed (retained) | `max(outbox_failed)` | · = 0.00 |
| Outbox events written and swept | `sum by (topic) (rate(outbox_events_written_total[5m]))` | order.canceled = 0.00813; order.confirmed = 0.0244; order.dispatched = 0.0163; order.placed = 0.0325 |
| Outbox events written and swept | `sum(rate(outbox_sweeper_requeued_total[5m]))` | · = 0.00 |

## New alerts

| Alert | Expression | Result |
| --- | --- | --- |
| JobFailureRatioHigh | `sum by (queue) (increase(jobs_runs_total{result=~"retry\|exhausted"}[15m])) / sum by (queue) (increase(jobs_runs_total[15m])) > 0.2 and sum by (queue) (increase(jobs_runs_total[15m])) >= 10` | empty |
| BreakerOpenLong | `sum by (breaker) (increase(breaker_state_changes_total{to="open"}[15m])) > 5` | empty |
| SemaphoreSaturated | `sum by (queue) (rate(business_semaphore_denials_total[15m])) > 0.1` | empty |
| SchedulerTaskFailingRepeatedly | `sum by (task) (increase(scheduler_task_runs_total{result="failed"}[30m])) >= 3` | empty |
| OutboxDeliveryLagHigh | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_lag_seconds_bucket[15m]))) > 300` | empty |
| OutboxConsumerFailingRatio | `sum by (consumer) (increase(outbox_deliveries_total{result!="ok"}[15m])) / sum by (consumer) (increase(outbox_deliveries_total[15m])) > 0.2 and sum by (consumer) (increase(outbox_deliveries_total[15m])) >= 10` | empty |
