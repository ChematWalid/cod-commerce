import { refusedOnTheWaySql } from '@cod/plugin-returns';

export const inStoresSql = (table: string): string =>
  `${table}."businessId" = $1 AND ($2::bigint[] IS NULL OR ${table}."storeId" = ANY($2::bigint[]))`;

export const MAY_BE_AT_CARRIER = `o."goodsSettledAt" IS NULL AND o."lostAt" IS NULL
  AND o.status NOT IN ('Cancelled', 'Pending', 'Scheduled')
  AND (o."returnedAt" IS NOT NULL OR (o."deliveredAt" IS NULL AND o.status <> 'Delivered'))`;

export const SENT_GOODS_SQL = `refused AS (
    SELECT * FROM (${refusedOnTheWaySql}) awaited WHERE ${inStoresSql('awaited')}
  ), open_order AS (
    SELECT o.id, o."storeId", o.status, o."deliveredAt", o."returnedAt"
    FROM cod_order o
    WHERE ${inStoresSql('o')} AND ${MAY_BE_AT_CARRIER}
    UNION
    SELECT o.id, o."storeId", o.status, o."deliveredAt", o."returnedAt"
    FROM goods_back short
    JOIN cod_order o ON o."businessId" = $1 AND o."storeId" = short."storeId" AND o.id = short."codOrderId"
    WHERE ${inStoresSql('short')} AND short."missingQty" > 0 AND short."reversedAt" IS NULL
      AND o.status <> 'Cancelled' AND o."lostAt" IS NULL AND o."goodsSettledAt" IS NULL
    UNION
    SELECT o.id, o."storeId", o.status, o."deliveredAt", o."returnedAt"
    FROM refused
    JOIN cod_order o ON o."businessId" = $1 AND o."storeId" = refused."storeId" AND o.id = refused."codOrderId"
  ), live AS (
    SELECT move."storeId", move."codOrderId", move."variantId", move."isCounted", move."unitCost",
      SUM(move.units) AS units
    FROM open_order o
    JOIN goods_move move ON move."businessId" = $1 AND move."storeId" = o."storeId" AND move."codOrderId" = o.id
      AND move.units > 0
    JOIN fulfillment f ON f.id = move."fulfilmentId" AND f.state <> 'Cancelled'
    GROUP BY move."storeId", move."codOrderId", move."variantId", move."isCounted", move."unitCost"
  ), back AS (
    SELECT goods."storeId", goods."codOrderId", goods."variantId",
      SUM(goods."restockedQty") AS restocked, SUM(goods."damagedQty") AS damaged,
      SUM(goods."writtenOffQty") AS "writtenOff",
      SUM(CASE WHEN heard."parcelId" IS NULL THEN 0 ELSE goods."missingQty" END) AS missing
    FROM open_order o
    JOIN goods_back goods ON goods."businessId" = $1 AND goods."storeId" = o."storeId" AND goods."codOrderId" = o.id
      AND goods."reversedAt" IS NULL
    JOIN return_record heard ON heard."businessId" = goods."businessId" AND heard."storeId" = goods."storeId"
      AND heard."codOrderId" = goods."codOrderId" AND heard.id = goods."returnId"
    GROUP BY goods."storeId", goods."codOrderId", goods."variantId"
  ), goods AS (
    SELECT live."variantId", o.status, o."deliveredAt", o."returnedAt", live."isCounted", live."unitCost", live.units AS "outQty",
      COALESCE(back.restocked, 0) AS "restockedQty",
      COALESCE(back.damaged, 0) AS "damagedQty",
      COALESCE(back."writtenOff", 0) AS "writtenOffQty",
      COALESCE(back.missing, 0) AS "missingInParcelQty",
      COALESCE(refused.units, 0) AS "refusedOnTheWayQty"
    FROM live
    JOIN open_order o ON o.id = live."codOrderId"
    LEFT JOIN back ON back."storeId" = live."storeId" AND back."codOrderId" = live."codOrderId"
      AND back."variantId" = live."variantId"
    LEFT JOIN refused ON refused."storeId" = live."storeId" AND refused."codOrderId" = live."codOrderId"
      AND refused."variantId" = live."variantId"
  )`;

const ALIKE_COLUMNS = `"isCounted", "unitCost",
      "outQty", "restockedQty", "damagedQty", "writtenOffQty", "missingInParcelQty", "refusedOnTheWayQty"`;

export const sentGoodsAlikeSql = (apart = ''): string => `
    SELECT ${apart}status, MAX("deliveredAt") AS "deliveredAt", MAX("returnedAt") AS "returnedAt", ${ALIKE_COLUMNS},
      COUNT(*) AS orders
    FROM goods
    GROUP BY ${apart}status, ("deliveredAt" IS NULL), ("returnedAt" IS NULL), ${ALIKE_COLUMNS}`;
