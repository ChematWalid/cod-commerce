const sameOrderAs = (table: string): string =>
  `${table}."businessId" = goods."businessId" AND ${table}."storeId" = goods."storeId"
   AND ${table}."codOrderId" = goods."codOrderId"`;

export const MISSING_GOODS_OF = {
  ordered: {
    table: 'cod_order',
    on: `ordered.id = goods."codOrderId" AND ordered."businessId" = goods."businessId"
         AND ordered."storeId" = goods."storeId" AND ordered."lostAt" IS NULL`,
  },
  sent: { table: 'goods_out', on: `${sameOrderAs('sent')} AND sent."variantId" = goods."variantId"` },
  heard: { table: 'return_record', on: `${sameOrderAs('heard')} AND heard.id = goods."returnId"` },
} as const;

export const COUNTED_MISSING_JOINS = Object.entries(MISSING_GOODS_OF)
  .map(([alias, { table, on }]) => `JOIN ${table} ${alias} ON ${on}`)
  .join('\n  ');

export const stillOpenSql = (units: string): string => `${units} > 0 AND goods."reversedAt" IS NULL`;
