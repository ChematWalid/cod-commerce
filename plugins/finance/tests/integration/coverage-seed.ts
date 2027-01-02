import type { FinanceKit } from './finance-kit';

export async function aCoverage(
  { newId, sql }: Pick<FinanceKit, 'newId' | 'sql'>,
  businessId: string,
  carrierAccountId: string,
) {
  const [collectionId, coverageId] = [newId(), newId()];
  await sql(
    `INSERT INTO carrier_collection ("businessId", id, "carrierAccountId", "coveredAmount", charges, "expectedAmount",
       "receivedAmount", difference, "orderCount", "isOpeningBalance", "occurredAt", "createdAt")
       VALUES ($1, $2, $3, 1, 0, 1, 1, 0, 1, false, now(), now())`,
    [businessId, collectionId, carrierAccountId],
  );
  await sql(
    `INSERT INTO carrier_collection_order ("businessId", "storeId", id, "collectionId", "codOrderId", "endId", amount,
       "isUnpaid") VALUES ($1, 5, $2, $3, $2, 1, 1, false)`,
    [businessId, coverageId, collectionId],
  );
  return coverageId;
}
