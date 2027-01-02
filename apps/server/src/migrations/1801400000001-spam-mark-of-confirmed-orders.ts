import type { MigrationInterface, QueryRunner } from 'typeorm';

export class SpamMarkOfConfirmedOrders1801400000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE "cod_order" o SET "isSpam" = false
      WHERE o."isSpam" AND (o."status" NOT IN ('Pending', 'Scheduled', 'Cancelled') OR EXISTS (
        SELECT 1 FROM "order_event" confirmed
        WHERE confirmed."businessId" = o."businessId" AND confirmed."codOrderId" = o."id"
          AND confirmed."kind" = 'status' AND confirmed."to" = 'Confirmed'
          AND NOT EXISTS (
            SELECT 1 FROM "order_event" marked
            WHERE marked."businessId" = o."businessId" AND marked."codOrderId" = o."id"
              AND marked."kind" = 'edit' AND marked."payload"->'changedFields' ? 'isSpam' AND marked."id" > confirmed."id"
          )
      ))`);
  }

  public down(): Promise<void> {
    return Promise.resolve();
  }
}
