# P5 monitoring evidence

From `scripts/evidence/P5.monitoring.sh`, image-relevant commit `0bee6efbe48fb4132e6655d1411ac775078496dd`. Synthetic data. The Grafana loading of every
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
Trace ID       : 11f701f71b67d3dd9b5b092349379192
    Parent ID      : 
    ID             : 0e2be138e445ad69
    Name           : job.run
    Kind           : Internal
    Start time     : 2026-12-23 04:43:42.467 +0000 UTC
    End time       : 2026-12-23 04:43:42.590301984 +0000 UTC
    Status code    : Unset
    Status message : 
Attributes:
     -> queue: Str(order-effects)
     -> attempt: Int(1)
Links:
SpanLink #0
     -> Trace ID: fb15f5d7a04ca7ec9272c592ddb443df
     -> ID: bdfd85aead27f25b
     -> TraceState: 
     -> DroppedAttributesCount: 0
```

## Queues dashboard

| Panel | Expression | Result |
| --- | --- | --- |
| Pool jobs by state | `sum by (pool, state) (queue_pool_jobs)` | bulk failed = 0.00; bulk delayed = 0.00; critical active = 0.00; critical waiting = 0.00 |
| Oldest waiting job per queue | `max by (queue) (queue_oldest_waiting_age_seconds)` | empty |
| Waiting jobs per queue | `sum by (queue) (queue_jobs{state="waiting"})` | empty |
| Active jobs per queue | `sum by (queue) (queue_jobs{state="active"})` | empty |
| Failed jobs (DLQ) per pool | `sum by (pool) (queue_pool_jobs{state="failed"})` | bulk = 0.00; critical = 0.00 |
| Failed jobs per queue | `sum by (queue) (queue_jobs{state="failed"})` | empty |
| Delayed jobs (retries) per queue | `sum by (queue) (queue_jobs{state="delayed"})` | empty |
| Time since each scheduled task last succeeded | `max by (task) (scheduler_task_last_success_age_seconds)` | job-reconciler = 257; visitor-session-purge = 257; outbox-sweeper = 17.0; distribution-reclaim = 257 |
| Job runs per queue and result | `sum by (queue, result) (rate(jobs_runs_total[5m]))` | integrations ok = 0.173; catalog-effects retry = 0.00; imports-exports ok = 0.00; platform-maintenance ok = 0.00 |
| Job run duration p95 | `histogram_quantile(0.95, sum by (le, queue) (rate(job_run_duration_seconds_bucket[5m])))` | order-effects = 0.650; outbox-relay = 0.451; catalog-effects = 0.467; integrations = 0.404 |
| Job wait p95 (first run) | `histogram_quantile(0.95, sum by (le, queue) (rate(job_wait_seconds_bucket[5m])))` | order-effects = 0.00950; storefront-revalidate = 0.0950; integrations = 0.00950; catalog-effects = 0.00950 |
| Scheduled task runs | `sum by (task, result) (increase(scheduler_task_runs_total[15m]))` | failed outbox-sweeper = 0.00; failed account-token-purge = 0.00; failed order-read-model-consistency = 0.00; ok outbox-sweeper = 5.46 |
| Scheduled task duration p95 | `histogram_quantile(0.95, sum by (le, task) (rate(scheduler_task_duration_seconds_bucket[15m])))` | outbox-sweeper = 0.282; intake-spool-replay = 0.437; visitor-flush = 0.437 |
| Breaker openings and closings | `sum by (breaker, to) (increase(breaker_state_changes_total[15m]))` | empty |
| Business semaphore denials | `sum by (queue) (rate(business_semaphore_denials_total[5m]))` | empty |
| Reconciler requeued and exhausted | `sum by (queue) (increase(job_reconciler_requeued_total[15m]))` | empty |
| Reconciler requeued and exhausted | `sum by (queue) (increase(job_reconciler_exhausted_total[15m]))` | empty |
| Outbox deliveries by consumer and result | `sum by (consumer, result) (rate(outbox_deliveries_total[5m]))` | customers-projection failed = 0.00; storefront-revalidate ok = 0.355; collections-membership retry = 0.00; collections-membership ok = 0.173 |
| Outbox delivery lag p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_lag_seconds_bucket[15m])))` | storefront-revalidate = 0.480; collections-membership = 0.480; storefront-projection = 0.480; catalog-packs-recompute = 0.480 |
| Outbox delivery duration p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_duration_seconds_bucket[15m])))` | storefront-revalidate = 0.0475; distribution-assign = 0.460; customers-projection = 0.300; storefront-projection = 0.480 |
| Outbox delivery attempts p95 | `histogram_quantile(0.95, sum by (le, consumer) (rate(outbox_delivery_attempts_bucket[15m])))` | storefront-revalidate = 0.950; storefront-projection = 0.950; catalog-packs-recompute = 0.950; collections-membership = 0.950 |
| Outbox parked and failed (retained) | `max(outbox_parked)` | · = 0.00 |
| Outbox parked and failed (retained) | `max(outbox_failed)` | · = 0.00 |
| Outbox events written and swept | `sum by (topic) (rate(outbox_events_written_total[5m]))` | order.dispatched = 0.0115; order.status_changed = 0.0340; order.placed = 0.0225; order.confirmed = 0.0169 |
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
