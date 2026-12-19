# duplicates-only

List query: `{"duplicates":"only"}`; business 1, page of 21.

20 timed list calls: p50 70.7 ms, p95 74.9 ms, max 76.1 ms (pass, budget 300 ms).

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
      AND o."createdAt" + (CAST($1 AS integer) * interval '1 hour'))) AS "is_duplicate" FROM "cod_order" "o" WHERE "o"."businessId" = $2 AND (("o"."storeId" IN ($3, $4, $5))) AND ((TRUE AND "o"."id" IN (SELECT own.id FROM cod_order own
  JOIN cod_order twin ON twin."businessId" = own."businessId" AND twin."storeId" = own."storeId"
    AND twin."phoneE164" = own."phoneE164" AND twin.id <> own.id AND twin.status = 'Pending'
    AND twin."createdAt" BETWEEN own."createdAt" - (CAST($1 AS integer) * interval '1 hour')
      AND own."createdAt" + (CAST($1 AS integer) * interval '1 hour')
  JOIN cod_order_item twin_line ON twin_line."businessId" = twin."businessId" AND twin_line."storeId" = twin."storeId"
    AND twin_line."codOrderId" = twin.id
  JOIN cod_order_item own_line ON own_line."businessId" = own."businessId" AND own_line."storeId" = own."storeId"
    AND own_line."codOrderId" = own.id AND own_line."variantId" = twin_line."variantId"
  WHERE own."businessId" = CAST($6 AS bigint) AND own.status = 'Pending'))) ORDER BY "o"."createdAt" DESC, "o"."id" DESC LIMIT 21
-- parameters
[24,"1","11","12","13","1"]
```

```
Limit  (cost=13551.31..13571.02 rows=1 width=1602) (actual time=84.762..87.398 rows=0 loops=1)
  Buffers: shared hit=150052 read=1
  ->  Result  (cost=13551.31..13571.02 rows=1 width=1602) (actual time=84.760..87.396 rows=0 loops=1)
        Buffers: shared hit=150052 read=1
        ->  Sort  (cost=13551.31..13551.31 rows=1 width=1601) (actual time=84.760..87.394 rows=0 loops=1)
              Sort Key: o."createdAt" DESC, o.id DESC
              Sort Method: quicksort  Memory: 25kB
              Buffers: shared hit=150052 read=1
              ->  Nested Loop  (cost=13547.63..13551.30 rows=1 width=1601) (actual time=84.754..87.388 rows=0 loops=1)
                    Buffers: shared hit=150052 read=1
                    ->  Unique  (cost=13547.21..13547.22 rows=2 width=16) (actual time=84.753..87.386 rows=0 loops=1)
                          Buffers: shared hit=150052 read=1
                          ->  Sort  (cost=13547.21..13547.21 rows=2 width=16) (actual time=84.753..87.385 rows=0 loops=1)
                                Sort Key: own.id
                                Sort Method: quicksort  Memory: 25kB
                                Buffers: shared hit=150052 read=1
                                ->  Gather  (cost=1001.70..13547.20 rows=2 width=16) (actual time=84.747..87.378 rows=0 loops=1)
                                      Workers Planned: 2
                                      Workers Launched: 2
                                      Buffers: shared hit=150052 read=1
                                      ->  Nested Loop  (cost=1.70..12547.00 rows=1 width=16) (actual time=81.079..81.081 rows=0 loops=3)
                                            Join Filter: (twin_line."variantId" = own_line."variantId")
                                            Buffers: shared hit=150052 read=1
                                            ->  Nested Loop  (cost=1.27..12002.33 rows=365 width=60) (actual time=81.077..81.078 rows=0 loops=3)
                                                  Join Filter: (twin."storeId" = own_line."storeId")
                                                  Buffers: shared hit=150052 read=1
                                                  ->  Merge Join  (cost=0.84..11662.10 rows=228 width=48) (actual time=81.077..81.077 rows=0 loops=3)
                                                        Merge Cond: ((own."storeId" = twin."storeId") AND (own."phoneE164" = twin."phoneE164"))
                                                        Join Filter: ((twin.id <> own.id) AND (twin."createdAt" >= (own."createdAt" - '24:00:00'::interval)) AND (twin."createdAt" <= (own."createdAt" + '24:00:00'::interval)))
                                                        Rows Removed by Join Filter: 37809
                                                        Buffers: shared hit=150052 read=1
                                                        ->  Parallel Index Only Scan using cod_order_pending_twins on cod_order own  (cost=0.42..5079.66 rows=46991 width=46) (actual time=0.030..7.290 rows=37809 loops=3)
                                                              Index Cond: ("businessId" = '1'::bigint)
                                                              Heap Fetches: 11
                                                              Buffers: shared hit=37551 read=1
                                                        ->  Index Only Scan using cod_order_pending_twins on cod_order twin  (cost=0.42..5737.54 rows=112779 width=46) (actual time=0.028..21.638 rows=113328 loops=3)
                                                              Index Cond: ("businessId" = '1'::bigint)
                                                              Heap Fetches: 33
                                                              Buffers: shared hit=112501
                                                  ->  Index Scan using "IDX_af3f325d9bb5997b8011ab5572" on cod_order_item own_line  (cost=0.43..1.48 rows=1 width=28) (never executed)
                                                        Index Cond: (("businessId" = '1'::bigint) AND ("storeId" = own."storeId") AND ("codOrderId" = own.id))
                                            ->  Index Scan using "IDX_af3f325d9bb5997b8011ab5572" on cod_order_item twin_line  (cost=0.43..1.48 rows=1 width=28) (never executed)
                                                  Index Cond: (("businessId" = '1'::bigint) AND ("storeId" = twin."storeId") AND ("codOrderId" = twin.id))
                    ->  Index Scan using "PK_5022860d99c674825b8c16d0ea3" on cod_order o  (cost=0.42..2.04 rows=1 width=1569) (never executed)
                          Index Cond: (id = own_line."codOrderId")
                          Filter: (("businessId" = '1'::bigint) AND ("storeId" = ANY ('{11,12,13}'::bigint[])))
        SubPlan 1
          ->  Nested Loop  (cost=1.28..19.69 rows=1 width=0) (never executed)
                ->  Nested Loop  (cost=0.85..16.91 rows=2 width=4) (never executed)
                      ->  Index Only Scan using cod_order_pending_twins on cod_order twin_1  (cost=0.42..8.46 rows=1 width=24) (never executed)
                            Index Cond: (("businessId" = o."businessId") AND ("storeId" = o."storeId") AND ("phoneE164" = o."phoneE164") AND ("createdAt" >= (o."createdAt" - '24:00:00'::interval)) AND ("createdAt" <= (o."createdAt" + '24:00:00'::interval)))
                            Filter: (id <> o.id)
                            Heap Fetches: 0
                      ->  Index Scan using "IDX_af3f325d9bb5997b8011ab5572" on cod_order_item twin_line_1  (cost=0.43..8.45 rows=1 width=28) (never executed)
                            Index Cond: (("businessId" = o."businessId") AND ("storeId" = o."storeId") AND ("codOrderId" = twin_1.id))
                ->  Index Scan using cod_order_item_variant on cod_order_item own_line_1  (cost=0.43..1.38 rows=1 width=4) (never executed)
                      Index Cond: (("businessId" = o."businessId") AND ("variantId" = twin_line_1."variantId") AND ("codOrderId" = o.id))
                      Filter: ("storeId" = o."storeId")
Planning:
  Buffers: shared hit=60
Planning Time: 5.458 ms
Execution Time: 87.597 ms
```
