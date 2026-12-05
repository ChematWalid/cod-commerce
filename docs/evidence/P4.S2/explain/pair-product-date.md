# pair-product-date

List query: `{"productId":"10007","datePreset":"30d"}`; business 1, page of 21.

20 timed list calls: p50 34.1 ms, p95 40.7 ms, max 50.1 ms (pass, budget 300 ms).

```sql
SELECT "o"."businessId" AS "o_businessId", "o"."storeId" AS "o_storeId", "o"."id" AS "o_id", "o"."orderId" AS "o_orderId", "o"."orderNumber" AS "o_orderNumber", "o"."status" AS "o_status", "o"."isSpam" AS "o_isSpam", "o"."assigneeId" AS "o_assigneeId", "o"."wilayaCode" AS "o_wilayaCode", "o"."communeOns" AS "o_communeOns", "o"."deliveryType" AS "o_deliveryType", "o"."phoneE164" AS "o_phoneE164", "o"."customerName" AS "o_customerName", "o"."address" AS "o_address", "o"."buyerNote" AS "o_buyerNote", "o"."overweightFeeShown" AS "o_overweightFeeShown", "o"."itemCount" AS "o_itemCount", "o"."total" AS "o_total", "o"."discountTotal" AS "o_discountTotal", "o"."hasDiscount" AS "o_hasDiscount", "o"."offerIds" AS "o_offerIds", "o"."source" AS "o_source", "o"."channel" AS "o_channel", "o"."attribution" AS "o_attribution", "o"."deviceId" AS "o_deviceId", "o"."pageMs" AS "o_pageMs", "o"."formMs" AS "o_formMs", "o"."fbp" AS "o_fbp", "o"."signals" AS "o_signals", "o"."carrierAccountId" AS "o_carrierAccountId", "o"."trackingStatus" AS "o_trackingStatus", "o"."lastStatusAt" AS "o_lastStatusAt", "o"."scheduledAt" AS "o_scheduledAt", "o"."createdAt" AS "o_createdAt", "o"."statusSince" AS "o_statusSince", "o"."searchText" AS "o_searchText", "o"."quoteHash" AS "o_quoteHash", "o"."buyerOrdersBefore" AS "o_buyerOrdersBefore", "o"."appliedOffers" AS "o_appliedOffers", "o"."customStatusId" AS "o_customStatusId", "o"."cancelReasonId" AS "o_cancelReasonId", "o"."cancelNote" AS "o_cancelNote", "o"."cancelSource" AS "o_cancelSource", "o"."confirmedAt" AS "o_confirmedAt", to_char(o."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "cursor_at", ("o"."status" = 'Pending' AND EXISTS (
  SELECT 1 FROM cod_order twin
  JOIN cod_order_item twin_line ON twin_line."businessId" = twin."businessId" AND twin_line."storeId" = twin."storeId"
    AND twin_line."codOrderId" = twin.id
  JOIN cod_order_item own_line ON own_line."businessId" = o."businessId" AND own_line."storeId" = o."storeId"
    AND own_line."codOrderId" = "o"."id" AND own_line."variantId" = twin_line."variantId"
  WHERE twin."businessId" = o."businessId" AND twin."storeId" = o."storeId" AND twin.id <> o.id
    AND twin.status = 'Pending'
    AND twin."phoneE164" = o."phoneE164"
    AND twin."createdAt" BETWEEN o."createdAt" - (CAST($1 AS integer) * interval '1 hour')
      AND o."createdAt" + (CAST($1 AS integer) * interval '1 hour'))) AS "is_duplicate" FROM "cod_order" "o" WHERE "o"."businessId" = $2 AND (("o"."storeId" IN ($3, $4, $5))) AND ((TRUE AND "o"."createdAt" >= $6 AND EXISTS (
  SELECT 1 FROM cod_order_item line
  WHERE line."businessId" = o."businessId" AND line."storeId" = o."storeId" AND line."codOrderId" = o.id
    AND line."productId" = $7))) ORDER BY "o"."createdAt" DESC, "o"."id" DESC LIMIT 21
-- parameters
[24,"1","11","12","13","2026-11-05T06:41:34.843Z","10007"]
```

```
Limit  (cost=1000.88..14583.39 rows=21 width=1602) (actual time=28.713..34.830 rows=21 loops=1)
  Buffers: shared hit=30370 read=865 written=2
  ->  Gather Merge  (cost=1000.88..221555.10 rows=341 width=1602) (actual time=28.711..34.815 rows=21 loops=1)
        Workers Planned: 2
        Workers Launched: 2
        Buffers: shared hit=30370 read=865 written=2
        ->  Nested Loop Semi Join  (cost=0.85..213801.40 rows=142 width=1601) (actual time=1.297..16.503 rows=15 loops=3)
              Buffers: shared hit=30323 read=865 written=2
              ->  Parallel Index Scan Backward using cod_order_list_business_newest on cod_order o  (cost=0.42..138657.71 rows=59123 width=1569) (actual time=0.054..3.790 rows=2071 loops=3)
                    Index Cond: (("businessId" = '1'::bigint) AND ("createdAt" >= '2026-11-05 06:41:34.843+00'::timestamp with time zone))
                    Filter: ("storeId" = ANY ('{11,12,13}'::bigint[]))
                    Buffers: shared hit=5936 read=344 written=1
              ->  Index Scan using "IDX_af3f325d9bb5997b8011ab5572" on cod_order_item line  (cost=0.43..1.27 rows=1 width=24) (actual time=0.006..0.006 rows=0 loops=6213)
                    Index Cond: (("businessId" = '1'::bigint) AND ("storeId" = o."storeId") AND ("codOrderId" = o.id))
                    Filter: ("productId" = 10007)
                    Rows Removed by Filter: 2
                    Buffers: shared hit=24387 read=521 written=1
        SubPlan 1
          ->  Nested Loop  (cost=1.28..19.69 rows=1 width=0) (actual time=0.011..0.011 rows=0 loops=14)
                Buffers: shared hit=47
                ->  Nested Loop  (cost=0.85..16.91 rows=2 width=4) (actual time=0.010..0.011 rows=0 loops=14)
                      Buffers: shared hit=47
                      ->  Index Only Scan using cod_order_pending_twins on cod_order twin  (cost=0.42..8.46 rows=1 width=24) (actual time=0.010..0.010 rows=0 loops=14)
                            Index Cond: (("businessId" = o."businessId") AND ("storeId" = o."storeId") AND ("phoneE164" = o."phoneE164") AND ("createdAt" >= (o."createdAt" - '24:00:00'::interval)) AND ("createdAt" <= (o."createdAt" + '24:00:00'::interval)))
                            Filter: (id <> o.id)
                            Rows Removed by Filter: 1
                            Heap Fetches: 0
                            Buffers: shared hit=47
                      ->  Index Scan using "IDX_af3f325d9bb5997b8011ab5572" on cod_order_item twin_line  (cost=0.43..8.45 rows=1 width=28) (never executed)
                            Index Cond: (("businessId" = o."businessId") AND ("storeId" = o."storeId") AND ("codOrderId" = twin.id))
                ->  Index Scan using cod_order_item_variant on cod_order_item own_line  (cost=0.43..1.38 rows=1 width=4) (never executed)
                      Index Cond: (("businessId" = o."businessId") AND ("variantId" = twin_line."variantId") AND ("codOrderId" = o.id))
                      Filter: ("storeId" = o."storeId")
Planning:
  Buffers: shared hit=30
Planning Time: 1.055 ms
Execution Time: 34.910 ms
```
