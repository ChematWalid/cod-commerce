/** The units of each variant that open returns of refused goods await from a carrier, by business, store and order. */
export const refusedOnTheWaySql = `SELECT r."businessId", r."storeId", r."codOrderId", i."variantId",
      SUM(i.quantity)::int AS units
    FROM return_record r
    JOIN return_record_item i ON i."businessId" = r."businessId" AND i."storeId" = r."storeId" AND i."returnId" = r.id
    WHERE r.kind = 'refused' AND r.state = 'open' AND r."parcelId" IS NOT NULL
    GROUP BY r."businessId", r."storeId", r."codOrderId", i."variantId"`;
