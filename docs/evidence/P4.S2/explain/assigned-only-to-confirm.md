# assigned-only-to-confirm

List query: `{"tab":"to-confirm"}`, scope `{"allStoreIds":[],"assigned":{"storeIds":["11","12","13"],"administratorId":"1003"}}`; business 1, page of 21.

20 timed list calls: p50 5.0 ms, p95 5.8 ms, max 6.0 ms (pass, budget 300 ms).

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
      AND o."createdAt" + (CAST($1 AS integer) * interval '1 hour'))) AS "is_duplicate" FROM "cod_order" "o" WHERE "o"."businessId" = $2 AND ((("o"."storeId" IN ($3, $4, $5) AND "o"."assigneeId" = $6))) AND ((TRUE AND "o"."status" IN ($7))) ORDER BY "o"."createdAt" DESC, "o"."id" DESC LIMIT 21
-- parameters
[24,"1","11","12","13","1003","Pending"]
```

```
Limit  (cost=0.42..804.32 rows=21 width=1602) (actual time=0.076..0.772 rows=21 loops=1)
  Buffers: shared hit=266
  ->  Index Scan Backward using cod_order_list_business_newest on cod_order o  (cost=0.42..354747.70 rows=9267 width=1602) (actual time=0.075..0.763 rows=21 loops=1)
        Index Cond: ("businessId" = '1'::bigint)
        Filter: (("assigneeId" = '1003'::bigint) AND (status = 'Pending'::text) AND ("storeId" = ANY ('{11,12,13}'::bigint[])))
        Rows Removed by Filter: 171
        Buffers: shared hit=266
        SubPlan 1
          ->  Nested Loop  (cost=1.28..19.69 rows=1 width=0) (actual time=0.018..0.018 rows=0 loops=21)
                Buffers: shared hit=69
                ->  Nested Loop  (cost=0.85..16.91 rows=2 width=4) (actual time=0.017..0.017 rows=0 loops=21)
                      Buffers: shared hit=69
                      ->  Index Only Scan using cod_order_pending_twins on cod_order twin  (cost=0.42..8.46 rows=1 width=24) (actual time=0.016..0.016 rows=0 loops=21)
                            Index Cond: (("businessId" = o."businessId") AND ("storeId" = o."storeId") AND ("phoneE164" = o."phoneE164") AND ("createdAt" >= (o."createdAt" - '24:00:00'::interval)) AND ("createdAt" <= (o."createdAt" + '24:00:00'::interval)))
                            Filter: (id <> o.id)
                            Rows Removed by Filter: 1
                            Heap Fetches: 0
                            Buffers: shared hit=69
                      ->  Index Scan using "IDX_af3f325d9bb5997b8011ab5572" on cod_order_item twin_line  (cost=0.43..8.45 rows=1 width=28) (never executed)
                            Index Cond: (("businessId" = o."businessId") AND ("storeId" = o."storeId") AND ("codOrderId" = twin.id))
                ->  Index Scan using cod_order_item_variant on cod_order_item own_line  (cost=0.43..1.38 rows=1 width=4) (never executed)
                      Index Cond: (("businessId" = o."businessId") AND ("variantId" = twin_line."variantId") AND ("codOrderId" = o.id))
                      Filter: ("storeId" = o."storeId")
Planning:
  Buffers: shared hit=12
Planning Time: 1.433 ms
Execution Time: 0.852 ms
```
