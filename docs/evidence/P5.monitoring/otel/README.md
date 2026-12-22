# P5 monitoring evidence

From `scripts/evidence/P5.monitoring.sh`, image-relevant commit `afa34fb640011cbb49255d25fba1d28c95e33cb6`. Synthetic data. The Grafana loading of every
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
| `scheduler_task_duration_seconds_bucket` | job, le, task | 55 |
| `scheduler_task_duration_seconds_count` | job, task | 5 |
| `scheduler_task_duration_seconds_sum` | job, task | 5 |
| `scheduler_task_runs_total` | job, result, task | 80 |

## job.run spans

450 printed, 366 with a link to the adder's span. One as printed:

```
Trace ID       : 0520490cefb52a191c4c5a49d7c88b14
    Parent ID      : 
    ID             : 65518c00e65f54be
    Name           : job.run
    Kind           : Internal
    Start time     : 2026-12-22 21:36:13.46 +0000 UTC
    End time       : 2026-12-22 21:36:13.563227364 +0000 UTC
    Status code    : Unset
    Status message : 
Attributes:
     -> queue: Str(order-effects)
     -> attempt: Int(1)
Links:
SpanLink #0
     -> Trace ID: c140805ba2364ad8084b3cd69532bc7e
     -> ID: e3bd11310f5f9e06
     -> TraceState: 
     -> DroppedAttributesCount: 0
```

## Queues dashboard

| Panel | Expression | Result |
| --- | --- | --- |
| Pool jobs by state | `sum by (pool, state) (queue_pool_jobs)` | critical delayed = 0.00; critical active = 0.00; critical failed = 0.00; bulk waiting = 0.00 |
| Oldest waiting job per queue | `max by (queue) (queue_oldest_waiting_age_seconds)` | empty |
| Waiting jobs per queue | `sum by (queue) (queue_jobs{state="waiting"})` | empty |
| Active jobs per queue | `sum by (queue) (queue_jobs{state="active"})` | empty |
| Failed jobs (DLQ) per pool | `sum by (pool) (queue_pool_jobs{state="failed"})` | critical = 0.00; bulk = 0.00 |
| Failed jobs per queue | `sum by (queue) (queue_jobs{state="failed"})` | empty |
| Delayed jobs (retries) per queue | `sum by (queue) (queue_jobs{state="delayed"})` | empty |
| Time since each scheduled task last succeeded | `max by (task) (scheduler_task_last_success_age_seconds)` | intake-spool-replay = 12.0; outbox-sweeper = 42.0; visitor-flush = 12.0; distribution-reclaim = 102 |
| Job runs per queue and result | `sum by (queue, result) (rate(jobs_runs_total[5m]))` | integrations exhausted = 0.00; integrations retry = 0.00; order-effects ok = 0.132; catalog-effects retry = 0.00 |
| Job run duration p95 | `histogram_quantile(0.95, sum by (le, queue) (rate(job_run_duration_seconds_bucket[5m])))` | outbox-relay = 0.340; order-effects = 0.430; dispatch = 0.651 |
| Job wait p95 (first run) | `histogram_quantile(0.95, sum by (le, queue) (rate(job_wait_seconds_bucket[5m])))` | outbox-relay = 0.340; dispatch = 0.440; order-effects = 0.0220 |
| Scheduled task runs | `sum by (task, result) (increase(scheduler_task_runs_total[15m]))` | failed customers-rebuild = 0.00; failed intake-hold-purge = 0.00; ok outbox-sweeper = 3.33; ok clean-orphaned-settings-store = 0.00 |
| Scheduled task duration p95 | `histogram_quantile(0.95, sum by (le, task) (rate(scheduler_task_duration_seconds_bucket[15m])))` | outbox-sweeper = 0.0480; visitor-flush = 0.0480; intake-spool-replay = 0.0480 |
| Breaker openings and closings | `sum by (breaker, to) (increase(breaker_state_changes_total[15m]))` | empty |
| Business semaphore denials | `sum by (queue) (rate(business_semaphore_denials_total[5m]))` | empty |
| Reconciler requeued and exhausted | `sum by (queue) (increase(job_reconciler_requeued_total[15m]))` | empty |
| Reconciler requeued and exhausted | `sum by (queue) (increase(job_reconciler_exhausted_total[15m]))` | empty |
| Outbox deliveries by consumer and result | `sum by (consumer, result) (rate(outbox_deliveries_total[5m]))` | customers-projection failed = 0.00; collections-membership failed = 0.00; storefront-revalidate retry = 0.00; customers-projection retry = 0.00 |
| Outbox delivery lag p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_lag_seconds_bucket[15m])))` | distribution-assign = 0.480; customers-projection = 0.480 |
| Outbox delivery duration p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_duration_seconds_bucket[15m])))` | customers-projection = 0.0917; distribution-assign = 0.0475 |
| Outbox delivery attempts p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_attempts_bucket[15m])))` | distribution-assign = 0.950; customers-projection = 0.950 |
| Outbox parked and failed (retained) | `max(outbox_parked)` | · = 0.00 |
| Outbox parked and failed (retained) | `max(outbox_failed)` | · = 0.00 |
| Outbox events written and swept | `sum by (topic) (rate(outbox_events_written_total[5m]))` | product.changed = 0.00; order.placed = 0.0311; order.canceled = 0.00777; order.status_changed = 0.0466 |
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
