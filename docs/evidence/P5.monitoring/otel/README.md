# P5 monitoring evidence

From `scripts/evidence/P5.monitoring.sh`, image-relevant commit `5ba1e3c7affbc22782d63738949f0b93711c9e7f`. Synthetic data. The Grafana loading of every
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
| `scheduler_task_duration_seconds_bucket` | job, le, task | 66 |
| `scheduler_task_duration_seconds_count` | job, task | 6 |
| `scheduler_task_duration_seconds_sum` | job, task | 6 |
| `scheduler_task_runs_total` | job, result, task | 80 |

## job.run spans

450 printed, 366 with a link to the adder's span. One as printed:

```
Trace ID       : e793fa2b779d96c2124c3b04be152bb7
    Parent ID      : 
    ID             : 037a7552f14ac122
    Name           : job.run
    Kind           : Internal
    Start time     : 2026-12-22 22:21:02.126 +0000 UTC
    End time       : 2026-12-22 22:21:02.219903686 +0000 UTC
    Status code    : Unset
    Status message : 
Attributes:
     -> queue: Str(order-effects)
     -> attempt: Int(1)
Links:
SpanLink #0
     -> Trace ID: 1997df68ac61113fec6662b3dbf4a937
     -> ID: 87bd6bcf2a16ba64
     -> TraceState: 
     -> DroppedAttributesCount: 0
```

## Queues dashboard

| Panel | Expression | Result |
| --- | --- | --- |
| Pool jobs by state | `sum by (pool, state) (queue_pool_jobs)` | bulk delayed = 0.00; bulk active = 0.00; critical active = 0.00; bulk waiting = 0.00 |
| Oldest waiting job per queue | `max by (queue) (queue_oldest_waiting_age_seconds)` | empty |
| Waiting jobs per queue | `sum by (queue) (queue_jobs{state="waiting"})` | empty |
| Active jobs per queue | `sum by (queue) (queue_jobs{state="active"})` | integrations = 1.00; catalog-effects = 1.00; outbox-relay = 2.00 |
| Failed jobs (DLQ) per pool | `sum by (pool) (queue_pool_jobs{state="failed"})` | critical = 0.00; bulk = 0.00 |
| Failed jobs per queue | `sum by (queue) (queue_jobs{state="failed"})` | empty |
| Delayed jobs (retries) per queue | `sum by (queue) (queue_jobs{state="delayed"})` | storefront-revalidate = 10.0 |
| Time since each scheduled task last succeeded | `max by (task) (scheduler_task_last_success_age_seconds)` | outbox-sweeper = 12.0; visitor-flush = 12.0; intake-spool-replay = 12.0; job-reconciler = 132 |
| Job runs per queue and result | `sum by (queue, result) (rate(jobs_runs_total[5m]))` | outbox-relay ok = 0.329; imports-exports retry = 0.00; storefront-revalidate ok = 0.238; order-effects ok = 0.0974 |
| Job run duration p95 | `histogram_quantile(0.95, sum by (le, queue) (rate(job_run_duration_seconds_bucket[5m])))` | integrations = 0.800; catalog-effects = 0.762; outbox-relay = 0.671; dispatch = 0.925 |
| Job wait p95 (first run) | `histogram_quantile(0.95, sum by (le, queue) (rate(job_wait_seconds_bucket[5m])))` | outbox-relay = 0.243; storefront-revalidate = 0.0953; catalog-effects = 0.0491; integrations = 0.0491 |
| Scheduled task runs | `sum by (task, result) (increase(scheduler_task_runs_total[15m]))` | ok clean-sessions = 0.00; failed abandoned-checkout-purge = 0.00; failed tenant-secret-kek-rotation = 0.00; ok clean-job-queue-index = 0.00 |
| Scheduled task duration p95 | `histogram_quantile(0.95, sum by (le, task) (rate(scheduler_task_duration_seconds_bucket[15m])))` | intake-spool-replay = 0.340; visitor-flush = 0.447; outbox-sweeper = 0.420 |
| Breaker openings and closings | `sum by (breaker, to) (increase(breaker_state_changes_total[15m]))` | empty |
| Business semaphore denials | `sum by (queue) (rate(business_semaphore_denials_total[5m]))` | empty |
| Reconciler requeued and exhausted | `sum by (queue) (increase(job_reconciler_requeued_total[15m]))` | empty |
| Reconciler requeued and exhausted | `sum by (queue) (increase(job_reconciler_exhausted_total[15m]))` | empty |
| Outbox deliveries by consumer and result | `sum by (consumer, result) (rate(outbox_deliveries_total[5m]))` | demo-log parked = 0.00; customers-projection parked = 0.00; catalog-packs-recompute retry = 0.00; spam-device-trusted parked = 0.00 |
| Outbox delivery lag p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_lag_seconds_bucket[15m])))` | storefront-projection = 3.80; catalog-packs-recompute = 3.40; storefront-revalidate = 3.82; collections-membership = 3.80 |
| Outbox delivery duration p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_duration_seconds_bucket[15m])))` | catalog-packs-recompute = 0.447; distribution-assign = 0.420; customers-projection = 0.0875; storefront-revalidate = 0.441 |
| Outbox delivery attempts p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_attempts_bucket[15m])))` | distribution-assign = 0.950; customers-projection = 0.950; collections-membership = 0.950; storefront-revalidate = 0.950 |
| Outbox parked and failed (retained) | `max(outbox_parked)` | · = 0.00 |
| Outbox parked and failed (retained) | `max(outbox_failed)` | · = 0.00 |
| Outbox events written and swept | `sum by (topic) (rate(outbox_events_written_total[5m]))` | order.status_changed = 0.0268; order.placed = 0.0178; order.canceled = 0.00446; order.confirmed = 0.0134 |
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
