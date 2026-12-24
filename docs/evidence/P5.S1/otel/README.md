# P5.S1 observability evidence

Produced by `scripts/evidence/P5.S1-otel.sh` from the built api and worker of image-relevant commit `582e5029c66e7cfeaf64295fc17a16c0e095eac5`, exporting
OTLP to the pinned collector, which forwards metrics to the pinned Prometheus (OTLP receiver). Synthetic data; no carrier
was called (Private Courier has no network). The collector ran without its tail sampler, so every span was printed; the
scrub processor stayed on. **The Grafana dashboard import was not tested: there is no Grafana image on this machine.**

`order_db_conflict_total` counts only a real Postgres lock conflict, which this run does not force: its series are there at
zero (checkout flow only) and no conflict was produced.

## Findings

None.

## Series and labels in Prometheus

| Series | Own labels | Resource labels |
| --- | --- | --- |
| `dispatch_attempts_total` | carrier_system="private-courier", reason="none", result="succeeded" | job=cod/cod-worker, instance=(none) |
| `dispatch_attempts_total` | carrier_system="private-courier", reason="notConfirmed", result="failed" | job=cod/cod-worker, instance=(none) |
| `dispatch_preflight_failures_total` | reason="notConfirmed" | job=cod/cod-api, instance=(none) |
| `carrier_accounts_changed_total` | action="connected", carrier_system="private-courier" | job=cod/cod-api, instance=(none) |
| `dispatch_duration_seconds_count` | carrier_system="private-courier" | job=cod/cod-worker, instance=(none) |
| `dispatch_oldest_dispatching_seconds` | (none) | job=cod/cod-worker, instance=(none) |
| `carrier_call_duration_seconds_count` | carrier_system="private-courier", result="ok" | job=cod/cod-worker, instance=(none) |
| `order_db_conflict_total` | flow="checkout", outcome="retried" | job=cod/cod-worker, instance=(none) |
| `order_db_conflict_total` | flow="checkout", outcome="gave_up" | job=cod/cod-api, instance=(none) |
| `order_db_conflict_total` | flow="checkout", outcome="retried" | job=cod/cod-api, instance=(none) |
| `order_db_conflict_total` | flow="checkout", outcome="gave_up" | job=cod/cod-worker, instance=(none) |

Raw data points as the collector printed them: [`metrics.txt`](metrics.txt).

## Spans

| Span | Trace | Id | Parent |
| --- | --- | --- | --- |
| carriers.dispatch.batch | `f09b29abf2d63554ae19f3580d2af6a3` | `def69852ad2e09a3` | start `e5e2c5651214760a` |
| carriers.dispatch.batch | `3bafd53e1334204a740fb2b99f6873f0` | `afb9b5c48af28969` | start `dc6be27b91f8e8d8` |
| carriers.dispatch.parcel | `e23a84288413ad78e1855b0f71217e29` | `47a661b21339f895` | JobQueue.start `80d3b7a5f7159a82` |
| carriers.dispatch.parcel | `e23a84288413ad78e1855b0f71217e29` | `e95c940b69bcd33d` | JobQueue.start `437605f8bfd9e8de` |
| carriers.adapter.call | `e23a84288413ad78e1855b0f71217e29` | `91ddca0936903f07` | carriers.dispatch.parcel `47a661b21339f895` |
| carriers.adapter.call | `e23a84288413ad78e1855b0f71217e29` | `bf7a0f1bb3d7a25c` | carriers.dispatch.parcel `e643d0409c432461` |

The three carriers spans carry no attributes of their own. A parcel span's parent is the job queue's span, in a trace apart
from the request that made the batch.

The spans as printed: [`spans.txt`](spans.txt).

## Every panel of ops/grafana/dashboards/delivery.json

`$__rate_interval` is written as 5m.

| Panel | Expression | Result |
| --- | --- | --- |
| Parcels settled per minute by carrier system and result | `sum by (carrier_system, result) (rate(dispatch_attempts_total[5m])) * 60` | private-courier succeeded = 0.929; private-courier failed = 0.465 |
| Failed parcels per minute by carrier system and reason | `sum by (carrier_system, reason) (rate(dispatch_attempts_total{result="failed"}[5m])) * 60` | private-courier notConfirmed = 0.465 |
| Oldest parcel still dispatching | `max(dispatch_oldest_dispatching_seconds)` | · = 0.00 |
| Orders refused before any parcel, per minute by reason | `sum by (reason) (rate(dispatch_preflight_failures_total[5m])) * 60` | notConfirmed = 0.463 |
| Dispatch duration p95 by carrier system | `histogram_quantile(0.95, sum by (le, carrier_system) (rate(dispatch_duration_seconds_bucket[5m])))` | private-courier = 0.950 |
| Carrier call duration p95 by carrier system | `histogram_quantile(0.95, sum by (le, carrier_system) (rate(carrier_call_duration_seconds_bucket[5m])))` | private-courier = 0.0950 |
| Carrier calls per minute by system and result | `sum by (carrier_system, result) (rate(carrier_call_duration_seconds_count[5m])) * 60` | private-courier ok = 0.929 |
| Carrier account changes per hour | `sum by (action, carrier_system) (increase(carrier_accounts_changed_total[1h]))` | connected private-courier = 1.66 |

## The dispatch alerts of ops/alerts/rules.yml

An alert's expression answers only while its condition holds, so "empty" means "not firing" when its names exist.

| Alert | Expression | Result |
| --- | --- | --- |
| DispatchFailureRatioHigh | `sum by (carrier_system) (rate(dispatch_attempts_total{result="failed", reason=~"carrierUnavailable\|carrierNoAnswer\|carrierRateLimited\|carrierRejected"}[15m])) / sum by (carrier_system) (rate(dispatch_attempts_total[15m])) > 0.2 and sum by (carrier_system) (increase(dispatch_attempts_total[15m])) >= 5` | empty: no matching series or too few samples |
| DispatchStuck | `max(dispatch_oldest_dispatching_seconds) > 600` | empty: no matching series or too few samples |
