import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class Inventory1799100000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "inventory_movement" (
    "businessId" bigint NOT NULL,
    "storeId" bigint,
    "recordedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "id" bigint NOT NULL,
    "variantId" integer NOT NULL,
    "productId" integer NOT NULL,
    "itemName" text NOT NULL,
    "itemSku" text NOT NULL,
    "bucket" text NOT NULL,
    "direction" text NOT NULL,
    "quantity" integer NOT NULL,
    "reason" text NOT NULL,
    "unitCost" integer,
    "previousUnitCost" integer,
    "note" text,
    "actorId" integer,
    "codOrderId" bigint,
    "parcelId" bigint,
    "returnId" bigint,
    CONSTRAINT "CHK_inventory_movement_store" CHECK ("storeId" IS NOT NULL),
    CONSTRAINT "CHK_inventory_movement_bucket" CHECK ("bucket" IN ('shelf', 'damaged', 'carrier')),
    CONSTRAINT "CHK_inventory_movement_direction" CHECK ("direction" IN ('in', 'out', 'none')),
    CONSTRAINT "CHK_inventory_movement_reason" CHECK ("reason" IN ('received', 'correction', 'stock_count', 'damaged', 'theft_or_loss', 'promotion_or_gift', 'order_dispatched', 'dispatch_cancelled', 'return_restocked', 'return_damaged', 'return_missing', 'price_change', 'parcel_lost', 'parcel_lost_reversed', 'missing_found', 'missing_damaged', 'missing_written_off')),
    CONSTRAINT "CHK_inventory_movement_cost" CHECK ("unitCost" >= 0),
    CONSTRAINT "CHK_inventory_movement_previous_cost" CHECK ("previousUnitCost" >= 0),
    CONSTRAINT "CHK_inventory_movement_quantity" CHECK (
      ("quantity" = 0 AND "direction" = 'none')
      OR ("quantity" > 0 AND ("direction" <> 'none' OR "bucket" = 'carrier'))
    ),
    PRIMARY KEY ("recordedAt", "id")
  ) PARTITION BY RANGE ("recordedAt")`);
    await queryRunner.query(`CREATE INDEX "IDX_inventory_movement_store_time" ON "inventory_movement" ("businessId", "storeId", "recordedAt")`);
    await queryRunner.query(`CREATE INDEX "IDX_inventory_movement_variant_time" ON "inventory_movement" ("businessId", "variantId", "recordedAt")`);
    await queryRunner.query(`CREATE INDEX "IDX_inventory_movement_order" ON "inventory_movement" ("businessId", "codOrderId") WHERE "codOrderId" IS NOT NULL`);
    await queryRunner.query(`CREATE TABLE "inventory_item" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "variantId" integer NOT NULL, "damagedQty" integer NOT NULL DEFAULT 0, "lowQuantity" integer, "unitCost" integer, CONSTRAINT "CHK_inventory_item_cost" CHECK ("unitCost" >= 0), CONSTRAINT "CHK_inventory_item_low" CHECK ("lowQuantity" >= 0), CONSTRAINT "CHK_inventory_item_damaged" CHECK ("damagedQty" >= 0), CONSTRAINT "CHK_inventory_item_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_94f5cbcb5f280f2f30bd4a9fd90" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_9de5768b0e334af585f6bad1d3" ON "inventory_item" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "inventory_item_scope" ON "inventory_item" ("businessId", "storeId", "variantId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "inventory_item_variant" ON "inventory_item" ("variantId")`);
    await queryRunner.query(`CREATE TABLE "goods_out" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "codOrderId" bigint NOT NULL, "variantId" integer NOT NULL, "parcelId" bigint, "outQty" integer NOT NULL DEFAULT 0, "journalledNet" integer NOT NULL DEFAULT 0, "journalledLost" integer NOT NULL DEFAULT 0, "isCounted" boolean NOT NULL, "countedVariantId" integer, "unitCost" integer, "dispatchedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "CHK_goods_out_counted" CHECK ("countedVariantId" IS NOT DISTINCT FROM CASE WHEN "isCounted" THEN "variantId" END), CONSTRAINT "CHK_goods_out_cost" CHECK ("unitCost" IS NULL OR ("isCounted" AND "unitCost" >= 0)), CONSTRAINT "CHK_goods_out_lost" CHECK ("journalledLost" >= 0), CONSTRAINT "CHK_goods_out_quantity" CHECK ("outQty" >= 0), CONSTRAINT "CHK_goods_out_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_79f2c6bf93e864e7d53c4d82e7b" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_1a1db46e53e3c09115324578cc" ON "goods_out" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "goods_out_variant" ON "goods_out" ("businessId", "variantId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "goods_out_scope" ON "goods_out" ("businessId", "storeId", "codOrderId", "variantId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "goods_out_order_variant" ON "goods_out" ("businessId", "codOrderId", "variantId")`);
    await queryRunner.query(`CREATE TABLE "goods_back" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "returnId" bigint NOT NULL, "codOrderId" bigint NOT NULL, "variantId" integer NOT NULL, "restockedQty" integer NOT NULL DEFAULT 0, "damagedQty" integer NOT NULL DEFAULT 0, "missingQty" integer NOT NULL DEFAULT 0, "missingSince" TIMESTAMP WITH TIME ZONE, "writtenOffQty" integer NOT NULL DEFAULT 0, "shelfMoved" integer NOT NULL DEFAULT 0, "damagedMoved" integer NOT NULL DEFAULT 0, CONSTRAINT "CHK_goods_back_moved" CHECK ("shelfMoved" BETWEEN -("damagedQty" + "missingQty" + "writtenOffQty") AND "restockedQty" AND "damagedMoved" BETWEEN 0 AND "damagedQty"), CONSTRAINT "CHK_goods_back_missing_since" CHECK ("missingQty" = 0 OR "missingSince" IS NOT NULL), CONSTRAINT "CHK_goods_back_written_off" CHECK ("writtenOffQty" >= 0), CONSTRAINT "CHK_goods_back_missing" CHECK ("missingQty" >= 0), CONSTRAINT "CHK_goods_back_damaged" CHECK ("damagedQty" >= 0), CONSTRAINT "CHK_goods_back_restocked" CHECK ("restockedQty" >= 0), CONSTRAINT "CHK_goods_back_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_8d055e4be4a37482ba5df43b099" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_c5fc75e12a5f878065e1df7a7e" ON "goods_back" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "goods_back_missing" ON "goods_back" ("businessId", "storeId", "missingSince", "id") WHERE "missingQty" > 0`);
    await queryRunner.query(`CREATE INDEX "goods_back_goods_out" ON "goods_back" ("businessId", "storeId", "codOrderId", "variantId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "goods_back_return_variant" ON "goods_back" ("businessId", "returnId", "variantId")`);
    await queryRunner.query(`CREATE TABLE "goods_move" ("businessId" bigint NOT NULL, "storeId" bigint, "movementId" integer NOT NULL, "codOrderId" bigint NOT NULL, "variantId" integer NOT NULL, "fulfilmentId" integer NOT NULL, "units" integer NOT NULL, "isCounted" boolean NOT NULL, "countedVariantId" integer, "unitCost" integer, CONSTRAINT "CHK_goods_move_counted" CHECK ("countedVariantId" IS NOT DISTINCT FROM CASE WHEN "isCounted" THEN "variantId" END), CONSTRAINT "CHK_goods_move_cost" CHECK ("unitCost" IS NULL OR ("isCounted" AND "unitCost" >= 0)), CONSTRAINT "CHK_goods_move_units" CHECK ("units" <> 0), CONSTRAINT "CHK_goods_move_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_92ed7adecaf92cbcb9614b67e41" PRIMARY KEY ("movementId"))`);
    await queryRunner.query(`CREATE INDEX "IDX_e8f7fd7dfe54de75af246a00aa" ON "goods_move" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "goods_move_order" ON "goods_move" ("businessId", "storeId", "codOrderId", "variantId")`);
    await queryRunner.query(`CREATE TABLE "inventory_event_key" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "eventKey" text NOT NULL, "bodyHash" text, "receivedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_inventory_event_key_body" CHECK (("eventKey" LIKE 'request:%') = ("bodyHash" IS NOT NULL)), CONSTRAINT "CHK_inventory_event_key_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_c689b5b1f7716251a4d9e0f0fb2" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_d2d389499cb4819f237074b5bf" ON "inventory_event_key" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "inventory_event_key_once" ON "inventory_event_key" ("businessId", "eventKey")`);
    await queryRunner.query(`ALTER TABLE "inventory_item" ADD CONSTRAINT "FK_4c81cbab682d8cf9c4f4e05a615" FOREIGN KEY ("variantId") REFERENCES "product_variant"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_out" ADD CONSTRAINT "FK_223d409f62819c2568fc9f26181" FOREIGN KEY ("businessId", "storeId", "codOrderId") REFERENCES "cod_order"("businessId","storeId","id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_out" ADD CONSTRAINT "FK_123aefd746eff38994e9d2e1dd0" FOREIGN KEY ("variantId") REFERENCES "product_variant"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_back" ADD CONSTRAINT "FK_0535012f8cafd709d954b5288a2" FOREIGN KEY ("businessId", "storeId", "codOrderId", "variantId") REFERENCES "goods_out"("businessId","storeId","codOrderId","variantId") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_out" ADD CONSTRAINT "FK_716f94efb325159e70718b50672" FOREIGN KEY ("businessId", "storeId", "codOrderId", "parcelId") REFERENCES "parcel"("businessId","storeId","codOrderId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_back" ADD CONSTRAINT "FK_be9a952c883a0405fd3ae160255" FOREIGN KEY ("businessId", "storeId", "codOrderId", "returnId") REFERENCES "return_record"("businessId","storeId","codOrderId","id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_move" ADD CONSTRAINT "FK_92ed7adecaf92cbcb9614b67e41" FOREIGN KEY ("movementId") REFERENCES "stock_movement"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_move" ADD CONSTRAINT "FK_a6f3522f5b3fecab0cc0492d27f" FOREIGN KEY ("fulfilmentId") REFERENCES "fulfillment"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_move" ADD CONSTRAINT "FK_bb14fb1a8fcd99634e984eeaf13" FOREIGN KEY ("businessId", "storeId", "codOrderId") REFERENCES "cod_order"("businessId","storeId","id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_move" ADD CONSTRAINT "FK_67bb53a58f2bc590c3bd760b7aa" FOREIGN KEY ("variantId") REFERENCES "product_variant"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_out" ADD CONSTRAINT "FK_605c7b7b0b29db73f10628d75c0" FOREIGN KEY ("businessId", "storeId", "countedVariantId") REFERENCES "inventory_item"("businessId","storeId","variantId") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_move" ADD CONSTRAINT "FK_367e7deac601269d95e93d8daef" FOREIGN KEY ("businessId", "storeId", "countedVariantId") REFERENCES "inventory_item"("businessId","storeId","variantId") ON DELETE NO ACTION ON UPDATE NO ACTION`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'Inventory1799100000000',
      lost: 'which products are counted, their stock history and what left with each order',
      when: ['"inventory_movement"', '"inventory_item"', '"goods_out"', '"goods_move"'],
    });
    await queryRunner.query(`DROP TABLE "goods_move"`);
    await queryRunner.query(`DROP TABLE "goods_back"`);
    await queryRunner.query(`DROP TABLE "goods_out"`);
    await queryRunner.query(`DROP TABLE "inventory_event_key"`);
    await queryRunner.query(`DROP TABLE "inventory_item"`);
    await queryRunner.query(`DROP TABLE "inventory_movement"`);
  }
}
