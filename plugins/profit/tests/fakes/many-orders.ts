type Sql = (statement: string, parameters?: readonly unknown[]) => Promise<unknown>;

type Link = 'exchangeOfOrderId' | 'exchangeOrderId';

export interface SeededFrom {
  readonly orderId: string;
  readonly firstId: number;
  readonly times: number;
  readonly days?: number;
  readonly links?: Readonly<Partial<Record<Link, number>>>;
}

export interface SeededRange {
  readonly businessId: string;
  readonly from: string;
  readonly before: string;
}

const DAYS_WITH_ORDERS = 15;
export const PER_ORDER_COSTS = 10;
const COST_RISES_ON = '2026-11-16';
const DAYS_BEFORE_IT_RISES = 6;
const [COST_BEFORE, COST_AFTER] = [5, 7];
export const [CARRIER_FEE, RETURN_FEE, REFUND, COMPENSATION, BOX] = [450, 200, 300, 1_000, 20];

export const costsOf = (orders: number): number => {
  const daily = DAYS_BEFORE_IT_RISES * COST_BEFORE + (DAYS_WITH_ORDERS - DAYS_BEFORE_IT_RISES) * COST_AFTER;
  return (orders / DAYS_WITH_ORDERS) * PER_ORDER_COSTS * daily;
};

const ORDER_TABLES = [
  { table: 'cod_order', ownIds: ['id', 'orderId'], from: 'id' },
  { table: 'cod_order_item', ownIds: ['id', 'codOrderId'], from: 'codOrderId' },
  { table: 'goods_out', ownIds: ['id', 'codOrderId'], from: 'codOrderId' },
] as const;
const RETURN_TABLES = [
  { table: 'return_record', ownIds: ['id', 'codOrderId'], from: 'codOrderId' },
  { table: 'return_record_item', ownIds: ['id', 'returnId', 'itemId'], from: 'returnId' },
  { table: 'return_record_line', ownIds: ['id', 'returnId'], from: 'returnId' },
  { table: 'goods_back', ownIds: ['id', 'codOrderId', 'returnId'], from: 'codOrderId' },
] as const;
type Copied = (typeof ORDER_TABLES | typeof RETURN_TABLES)[number];

const ROWS_PER_ORDER = ['parcel', 'parcel_end', 'packaging_use', 'carrier_collection_order', 'carrier_charge_entry'];

export const BIG_TABLES: readonly string[] = [
  ...[...ORDER_TABLES, ...RETURN_TABLES].map(({ table }) => table),
  ...[...ROWS_PER_ORDER, 'finance_due', 'finance_due_entry'],
];
export const SMALL_TABLES = ['carrier_collection', 'carrier_collection_difference', 'expense', 'expense_amount'];

const onItsDay = (column: string, days: number): string =>
  `'${column}', row."${column}" + (n % ${String(days)}) * interval '1 day'`;

const copying =
  (tables: readonly Copied[]) =>
  async (sql: Sql, { orderId, firstId, times, days = DAYS_WITH_ORDERS, links = {} }: SeededFrom): Promise<void> => {
    const linked = Object.entries(links).map(([column, first]) => `'${column}', ${String(first)} + n`);
    for (const { table, ownIds, from } of tables) {
      const ids = ownIds.map((column) => `'${column}', $2::bigint + n`);
      const ended = table === 'cod_order' ? [onItsDay('deliveredAt', days), onItsDay('returnedAt', days)] : [];
      const processed = table === 'return_record' ? [onItsDay('processedAt', days)] : [];
      await sql(
        `INSERT INTO ${table} SELECT made.* FROM ${table} row
           CROSS JOIN generate_series(1, $3::int) n
           CROSS JOIN LATERAL jsonb_populate_record(row, jsonb_build_object(${[...ids, ...linked, ...ended, ...processed].join(', ')})) made
           WHERE row."${from}" = $1`,
        [orderId, firstId, times],
      );
      await sql(`ANALYZE ${table}`);
    }
  };

export const copyOrder = copying(ORDER_TABLES);
export const copyReturn = copying(RETURN_TABLES);

const ORDERS_OF_RANGE = `cod_order o WHERE o."businessId" = $1
  AND COALESCE(o."deliveredAt", o."returnedAt") >= $2 AND COALESCE(o."deliveredAt", o."returnedAt") < $3`;
const ENDED_AT = `COALESCE(o."deliveredAt", o."returnedAt")`;

const PARCELS = `INSERT INTO parcel (id, "businessId", "storeId", "codOrderId", "orderId", "carrierAccountId", "batchId",
    reference, state, "openingAllowed", "createdAt", "stateAt", "dispatchedAt", "trackingStatus")
  SELECT o.id, o."businessId", o."storeId", o.id, o."orderId", 1, 9, 'size-' || o.id, 'dispatched', true,
    o."createdAt", o."createdAt", o."createdAt", lower(o.status)
  FROM ${ORDERS_OF_RANGE}`;

const ENDS = `INSERT INTO parcel_end (id, "businessId", "storeId", "codOrderId", "parcelId", "end", "endedAt", "recordedAt",
    source, "stageBefore")
  SELECT o.id, o."businessId", o."storeId", o.id, o.id, lower(o.status), ${ENDED_AT}, ${ENDED_AT}, 'carrier', 'in-transit'
  FROM ${ORDERS_OF_RANGE}`;

const BOXES = `WITH box AS (
    INSERT INTO packaging (id, "businessId", "storeId", name)
    SELECT MIN(o.id), $1, o."storeId", 'Box of ' || MIN(o.id) FROM ${ORDERS_OF_RANGE} GROUP BY o."storeId"
    RETURNING id, "storeId"
  )
  INSERT INTO packaging_use (id, "businessId", "storeId", "codOrderId", "packagingId", "isWanted", "unitCost")
  SELECT o.id, o."businessId", o."storeId", o.id, box.id, true, ${String(BOX)}
  FROM cod_order o JOIN box ON box."storeId" = o."storeId" WHERE o."businessId" = $1
    AND ${ENDED_AT} >= $2 AND ${ENDED_AT} < $3`;

const PAYOUTS = `WITH made AS (
    INSERT INTO carrier_collection (id, "businessId", "carrierAccountId", "walletId", "coveredAmount", charges,
      "expectedAmount", "receivedAmount", difference, "orderCount", "isOpeningBalance", "occurredAt", "createdAt")
    SELECT MIN(o.id), $1, 1, 1, SUM(o.total), 0, SUM(o.total), SUM(o.total) - COUNT(*) * ${String(CARRIER_FEE)},
      -COUNT(*) * ${String(CARRIER_FEE)}, COUNT(*), false, o."deliveredAt", o."deliveredAt"
    FROM ${ORDERS_OF_RANGE} AND o."deliveredAt" IS NOT NULL
    GROUP BY o."deliveredAt"
    RETURNING id, difference, "createdAt"
  ), kept AS (
    INSERT INTO carrier_collection_difference (id, "businessId", "collectionId", category, amount)
    SELECT made.id, $1, made.id, 'delivery-fees', made.difference FROM made
  )
  INSERT INTO carrier_collection_order (id, "businessId", "storeId", "collectionId", "codOrderId", "endId", amount, "isUnpaid")
  SELECT o.id, o."businessId", o."storeId", made.id, o.id, o.id, o.total, false
  FROM cod_order o JOIN made ON made."createdAt" = o."deliveredAt" WHERE o."businessId" = $1`;

const RETURN_FEES = `INSERT INTO carrier_charge_entry (id, "businessId", "storeId", "carrierAccountId", kind, amount,
    "occurredAt", "createdAt", "codOrderId")
  SELECT o.id, o."businessId", o."storeId", 1, 'return-fee', ${String(RETURN_FEE)}, ${ENDED_AT}, ${ENDED_AT}, o.id
  FROM ${ORDERS_OF_RANGE} AND o."returnedAt" IS NOT NULL`;

const DUES = `WITH made AS (
    INSERT INTO finance_due (id, "businessId", "storeId", kind, "codOrderId", "returnId", "parcelId", "endId",
      "carrierAccountId", "dueAt", "createdAt")
    SELECT o.id, o."businessId", o."storeId", owed.kind, o.id, refunded.id, owed.named, owed.named, owed.named,
      ${ENDED_AT}, ${ENDED_AT}
    FROM cod_order o
    LEFT JOIN return_record refunded ON refunded."businessId" = o."businessId" AND refunded."codOrderId" = o.id
      AND refunded.kind = 'after-delivery'
    CROSS JOIN LATERAL (
      SELECT CASE WHEN o."deliveredAt" IS NULL THEN 'carrier-compensation' ELSE 'buyer-refund' END AS kind,
        CASE WHEN o."deliveredAt" IS NULL THEN o.id END AS named
    ) owed
    WHERE o."businessId" = $1 AND ${ENDED_AT} >= $2 AND ${ENDED_AT} < $3
      AND (o."deliveredAt" IS NULL OR o."exchangeOfOrderId" IS NOT NULL OR refunded.id IS NOT NULL)
    RETURNING *
  )
  INSERT INTO finance_due_entry (id, "businessId", "storeId", "dueId", sequence, kind, amount, "walletId", method,
    "occurredAt", "createdAt")
  SELECT made.id, made."businessId", made."storeId", made.id, 1, 'payment',
    CASE made.kind WHEN 'buyer-refund' THEN ${String(REFUND)} ELSE ${String(COMPENSATION)} END, 1, 'cash',
    made."dueAt", made."dueAt"
  FROM made`;

const COSTS = `WITH made AS (
    INSERT INTO expense (id, "businessId", "storeId", "productId", schedule, category, name, "startsOn", "createdAt")
    SELECT $2::bigint + n, $1, CASE WHEN n <= 2 THEN sold."storeId" END, CASE WHEN n = 1 THEN sold."productId" END,
      'per-order', 'packaging', 'Cost ' || n, '2026-01-01', '2026-01-01'
    FROM generate_series(1, ${String(PER_ORDER_COSTS)}) n
    CROSS JOIN (SELECT "storeId", "productId" FROM cod_order_item WHERE "businessId" = $1 LIMIT 1) sold
    RETURNING id
  )
  INSERT INTO expense_amount (id, "businessId", "expenseId", "validFrom", amount, "createdAt")
  SELECT made.id * 10 + valid.place, $1, made.id, valid.day, valid.amount, '2026-01-01'
  FROM made
  CROSS JOIN (VALUES (1, date '2026-01-01', ${String(COST_BEFORE)}), (2, date '${COST_RISES_ON}', ${String(COST_AFTER)}))
    AS valid (place, day, amount)`;

export async function moneyOfOrders(sql: Sql, { businessId, from, before }: SeededRange): Promise<void> {
  for (const statement of [PARCELS, ENDS, BOXES, PAYOUTS, RETURN_FEES, DUES])
    await sql(statement, [businessId, from, before]);
}

export const costsPerOrder = (sql: Sql, businessId: string, firstCostId: number): Promise<unknown> =>
  sql(COSTS, [businessId, firstCostId]);
