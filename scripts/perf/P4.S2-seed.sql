-- P4.S2 order list seed (Task 5, M6): synthetic `cod_order` / `cod_order_item` / `order_counter` rows for the EXPLAIN
-- evidence. Run by scripts/perf/P4.S2-explain.ts on a throwaway database only, after the non-PK indexes are dropped.
-- The row count is read from the session setting `cod.seed_rows`.
--
-- Shape: 2 businesses x 3 stores, store 11 of business 1 holds 60 % of the rows, the five others 8 % each; one year of
-- orders, Pending and Scheduled ones within the last 30 days; 1.6 lines per order; 30 % unassigned, five agents per
-- business; 2 % with a custom status; 20 % with an offer, 10 % with a promo code; phones repeat (returning buyers).
-- Data is synthetic: no real buyer.

SELECT setseed(0.42);

INSERT INTO cod_order ("businessId", "storeId", "id", "orderId", "orderNumber", "status", "isSpam", "assigneeId",
  "wilayaCode", "communeOns", "deliveryType", "phoneE164", "customerName", "itemCount", "total", "discountTotal",
  "hasDiscount", "offerIds", "source", "channel", "signals", "lastStatusAt", "createdAt", "statusSince", "searchText",
  "buyerOrdersBefore", "appliedOffers", "customStatusId", "cancelReasonId", "confirmedAt")
SELECT s.business, s.store, s.g, s.g, s.number, s.status, false,
  CASE WHEN s.r_assignee < 0.3 THEN NULL ELSE s.business * 1000 + 1 + floor(s.r_assignee * 50)::int % 5 END,
  s.wilaya, s.wilaya::int * 100 + 1, CASE WHEN s.r_delivery < 0.7 THEN 'home' ELSE 'stopdesk' END,
  s.phone, s.name, s.items, s.total, CASE WHEN s.r_discount < 0.2 THEN 500 ELSE 0 END, s.r_discount < 0.2,
  CASE WHEN s.r_offer < 0.2 THEN ARRAY[s.business * 100 + 1 + floor(s.r_offer * 500)::int % 10]::bigint[] ELSE '{}' END,
  'storefront', 'storefront', '{}', s.created, s.created, s.created,
  cod_normalize_for_search(concat_ws(' ', s.number, s.name, s.phone, '0' || substr(s.phone, 5),
    s.product_names)),
  floor(s.r_phone * 3)::int,
  CASE WHEN s.r_offer < 0.1
    THEN jsonb_build_array(jsonb_build_object('offerId', (s.business * 100 + 1)::text, 'amount', 500, 'code', 'PROMO' || (1 + floor(s.r_offer * 50)::int)))
    ELSE '[]'::jsonb END,
  CASE WHEN s.r_custom < 0.02 THEN s.business * 10 + 1 + floor(s.r_custom * 150)::int % 3 END,
  CASE WHEN s.status = 'Cancelled' THEN s.business * 10 + 1 END,
  CASE WHEN s.status NOT IN ('Pending', 'Scheduled', 'Cancelled') THEN s.created + interval '2 hours' END
FROM (
  SELECT t.*,
    CASE WHEN t.store BETWEEN 11 AND 13 THEN 1 ELSE 2 END AS business,
    '#' || lpad(t.g::text, 8, '0') AS number,
    now() - (CASE WHEN t.status IN ('Pending', 'Scheduled') THEN 30 ELSE 365 END * t.r_created) * interval '1 day'
      AS created,
    lpad((1 + floor(power(t.r_wilaya, 2) * 58))::text, 2, '0') AS wilaya,
    '+213' || (5 + t.g % 3) || lpad(((t.g * 7919) % 2000003)::text, 8, '0') AS phone,
    (ARRAY['Amine','Yasmine','Karim','Sara','Walid','Nour','Rachid','Lina','Sofiane','Imane','Mohamed','Fatima',
       'أمين','ياسمين','كريم','سارة'])[1 + floor(t.r_name * 16)::int]
      || ' ' ||
    (ARRAY['Benali','Haddad','Boudiaf','Mansouri','Cherif','Belkacem','Saidi','Kaci','Meziane','Bouzid',
       'بن علي','حداد','منصوري','شريف'])[1 + floor(t.r_name * 1400)::int % 14] AS name,
    (SELECT string_agg(
        (ARRAY['Montre connectee','Sac a main','Ecouteurs sans fil','Creme visage','Parfum oud','Chaussures sport',
           'Lampe LED','Robe ete','ساعة ذكية','حقيبة يد'])[1 + (t.g * 31 + k * 17) % 10]
          || ' ' || ((t.g * 31 + k * 17) % 200), ' ')
       FROM generate_series(1, t.items) k) AS product_names
  FROM (
    SELECT u.*,
      CASE WHEN u.r_store < 0.6 THEN 11 ELSE (ARRAY[12, 13, 21, 22, 23])[1 + floor((u.r_store - 0.6) * 12.5)::int] END
        AS store,
      CASE WHEN u.r_status < 0.15 THEN 'Pending' WHEN u.r_status < 0.25 THEN 'Confirmed'
        WHEN u.r_status < 0.28 THEN 'Scheduled' WHEN u.r_status < 0.43 THEN 'Cancelled'
        WHEN u.r_status < 0.46 THEN 'Shipped' WHEN u.r_status < 0.47 THEN 'PartiallyShipped'
        WHEN u.r_status < 0.85 THEN 'Delivered' WHEN u.r_status < 0.86 THEN 'PartiallyDelivered'
        ELSE 'Returned' END AS status,
      CASE WHEN u.r_items < 0.5 THEN 1 WHEN u.r_items < 0.9 THEN 2 ELSE 3 END AS items,
      2000 + floor(u.r_items * 20000)::int AS total
    FROM (
      SELECT g::bigint AS g, random() AS r_store, random() AS r_status, random() AS r_created, random() AS r_assignee,
        random() AS r_wilaya, random() AS r_delivery, random() AS r_items, random() AS r_discount, random() AS r_offer,
        random() AS r_custom, random() AS r_name, random() AS r_phone
      FROM generate_series(1, current_setting('cod.seed_rows')::bigint) g
    ) u
  ) t
) s;

-- Lines: product p in 1..200 per business (same rotation the search text named), two variants each.
INSERT INTO cod_order_item ("businessId", "storeId", "id", "codOrderId", "variantId", "productId", "quantity",
  "unitPrice", "totalPrice", "offerIds", "kind")
SELECT o."businessId", o."storeId", o.id * 4 + k, o.id,
  (o."businessId" * 10000 + (o.id * 31 + k * 17) % 200) * 2 + k % 2,
  o."businessId" * 10000 + (o.id * 31 + k * 17) % 200,
  1, o.total / o."itemCount", o.total / o."itemCount", '{}', 'cart'
FROM cod_order o, generate_series(1, o."itemCount") k;

-- The tab counts read the counter; it matches the rows.
INSERT INTO order_counter ("businessId", "storeId", "id", "status", "count")
SELECT "businessId", "storeId", row_number() OVER (), status, count(*)
FROM cod_order GROUP BY "businessId", "storeId", status;
