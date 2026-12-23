# Storefront series after the run (#554)

## `sum by (event) (storefront_client_issues_total) > 0`

```text
{"event":"order_failed"} 1
```

## `sum by (route, status) (storefront_request_duration_seconds_count)`

```text
{"route":"/_t/[locale]/[storeId]/[binding]","status":"2xx"} 4
{"route":"/_t/[locale]/[storeId]/[binding]/products","status":"2xx"} 4
{"route":"/api/internal/revalidate","status":"2xx"} 86
```

## `sum by (layer, result) (storefront_cache_lookups_total)`

```text
{"layer":"data","result":"hit"} 15
{"layer":"data","result":"miss"} 6
{"layer":"isr","result":"hit"} 6
{"layer":"isr","result":"miss"} 2
{"layer":"store","result":"hit"} 7
{"layer":"store","result":"miss"} 1
```

