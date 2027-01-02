import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const LOCATIONS_SOMEBODY_ADDED_OR_CHANGED = `"inventory_location" location WHERE NOT EXISTS (
        SELECT 1 FROM "store" WHERE "store"."businessId" = location."businessId" AND "store"."id" = location."storeId"
          AND location."id" = "store"."id" AND location."name" = "store"."name" AND location."kind" = 'warehouse'
          AND num_nonnulls(location."wilayaCode", location."address") = 0
          AND location."holdsRest" AND location."isDefault" AND location."shipsFromHere" AND location."isOpen")`;

export class StockLocations1799600000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.createLocations(queryRunner);
    await this.createElsewhere(queryRunner);
    await this.giveNewStoresTheirFirstLocation(queryRunner);
    await this.giveEveryStoreItsFirstLocation(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'StockLocations1799600000000',
      lost: 'the stock locations stores added or changed and the units kept in them',
      when: ['"inventory_elsewhere"', LOCATIONS_SOMEBODY_ADDED_OR_CHANGED],
    });
    await queryRunner.query(`DROP TRIGGER "store_first_location" ON "store"`);
    await queryRunner.query(`DROP FUNCTION store_first_location()`);
    await queryRunner.query(`DROP TABLE "inventory_elsewhere"`);
    await queryRunner.query(`DROP TABLE "inventory_location"`);
  }

  private async createLocations(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "inventory_location" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "name" text NOT NULL, "kind" text NOT NULL, "wilayaCode" text, "address" text, "holdsRest" boolean NOT NULL, "isDefault" boolean NOT NULL, "shipsFromHere" boolean NOT NULL, "closedAt" TIMESTAMP WITH TIME ZONE, "isOpen" boolean NOT NULL, CONSTRAINT "CHK_inventory_location_rest" CHECK (NOT "holdsRest" OR "isOpen"), CONSTRAINT "CHK_inventory_location_default" CHECK (NOT "isDefault" OR ("isOpen" AND "shipsFromHere")), CONSTRAINT "CHK_inventory_location_open" CHECK ("isOpen" = ("closedAt" IS NULL)), CONSTRAINT "CHK_inventory_location_kind" CHECK ("kind" IN ('warehouse', 'shop', 'carrier_hub')), CONSTRAINT "CHK_inventory_location_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_1eea99c8c645d7541002473a015" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_66cb5c7fe0d2fd5e9d1fe6c606" ON "inventory_location" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "inventory_location_place" ON "inventory_location" ("businessId", "storeId", "id", "holdsRest", "isOpen")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "inventory_location_scope" ON "inventory_location" ("businessId", "storeId", "id")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "inventory_location_rest" ON "inventory_location" ("businessId", "storeId") WHERE "holdsRest"`);
    await queryRunner.query(`CREATE UNIQUE INDEX "inventory_location_default" ON "inventory_location" ("businessId", "storeId") WHERE "isDefault"`);
  }

  private async createElsewhere(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "inventory_elsewhere" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "variantId" integer NOT NULL, "locationId" bigint NOT NULL, "quantity" integer NOT NULL, "holdsRest" boolean NOT NULL DEFAULT false, "isOpen" boolean NOT NULL DEFAULT true, CONSTRAINT "CHK_inventory_elsewhere_place" CHECK (NOT "holdsRest" AND "isOpen"), CONSTRAINT "CHK_inventory_elsewhere_quantity" CHECK ("quantity" > 0), CONSTRAINT "CHK_inventory_elsewhere_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_838bf0ac664a73c0588e7cbb884" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_807ff66f4f0474507bc18db9a4" ON "inventory_elsewhere" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "inventory_elsewhere_location" ON "inventory_elsewhere" ("businessId", "storeId", "locationId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "inventory_elsewhere_scope" ON "inventory_elsewhere" ("businessId", "storeId", "variantId", "locationId")`);
    await queryRunner.query(`ALTER TABLE "inventory_elsewhere" ADD CONSTRAINT "FK_884b004497cf685f267b05d48ab" FOREIGN KEY ("businessId", "storeId", "variantId") REFERENCES "inventory_item"("businessId","storeId","variantId") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "inventory_elsewhere" ADD CONSTRAINT "FK_2675e96e40f946122feb7c5629c" FOREIGN KEY ("businessId", "storeId", "locationId", "holdsRest", "isOpen") REFERENCES "inventory_location"("businessId","storeId","id","holdsRest","isOpen") ON DELETE NO ACTION ON UPDATE NO ACTION`);
  }

  private async giveNewStoresTheirFirstLocation(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE FUNCTION store_first_location() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    INSERT INTO "inventory_location" ("businessId", "storeId", "id", "name", "kind", "holdsRest", "isDefault", "shipsFromHere", "isOpen")
    VALUES (NEW."businessId", NEW."id", NEW."id", NEW."name", 'warehouse', true, true, true, true);
    RETURN NULL;
  END;
  $$`);
    await queryRunner.query(`CREATE TRIGGER "store_first_location" AFTER INSERT ON "store"
    FOR EACH ROW EXECUTE FUNCTION store_first_location()`);
  }

  private async giveEveryStoreItsFirstLocation(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "inventory_location" ("businessId", "storeId", "id", "name", "kind", "holdsRest", "isDefault", "shipsFromHere", "isOpen")
       SELECT "businessId", "id", "id", "name", 'warehouse', true, true, true, true FROM "store"`,
    );
  }
}
