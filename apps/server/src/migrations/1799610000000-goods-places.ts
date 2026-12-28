import type { MigrationInterface, QueryRunner } from 'typeorm';

export class GoodsPlaces1799610000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.createMovementPlaces(queryRunner);
    await this.createGoodsOutPlaces(queryRunner);
    await this.createParcelOrigins(queryRunner);
    await queryRunner.query(`ALTER TABLE "inventory_movement" ADD "locationId" bigint`);
    await queryRunner.query(`ALTER TABLE "inventory_movement" ADD "closedLocationId" bigint`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "parcel_origin"`);
    await queryRunner.query(`DROP TABLE "goods_out_place"`);
    await queryRunner.query(`DROP TABLE "movement_place"`);
    await queryRunner.query(`DROP FUNCTION movement_places_add_up()`);
    await queryRunner.query(`DROP INDEX "goods_move_scope"`);
    await queryRunner.query(`ALTER TABLE "inventory_movement" DROP COLUMN "closedLocationId"`);
    await queryRunner.query(`ALTER TABLE "inventory_movement" DROP COLUMN "locationId"`);
  }

  private async createMovementPlaces(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE UNIQUE INDEX "goods_move_scope" ON "goods_move" ("businessId", "storeId", "movementId")`);
    await queryRunner.query(`CREATE TABLE "movement_place" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "movementId" integer NOT NULL, "locationId" bigint NOT NULL, "units" integer NOT NULL, CONSTRAINT "CHK_movement_place_units" CHECK ("units" <> 0), CONSTRAINT "CHK_movement_place_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_85dbf9c44a12ac91c8e6398c34c" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_8bdeb1d86e1b21f6d2a15e0729" ON "movement_place" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "movement_place_location" ON "movement_place" ("businessId", "storeId", "locationId")`);
    await queryRunner.query(`CREATE INDEX "movement_place_movement" ON "movement_place" ("businessId", "storeId", "movementId")`);
    await queryRunner.query(`ALTER TABLE "movement_place" ADD CONSTRAINT "FK_18581bc88f90dfe6f367bf738bf" FOREIGN KEY ("businessId", "storeId", "movementId") REFERENCES "goods_move"("businessId","storeId","movementId") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "movement_place" ADD CONSTRAINT "FK_6f652eaefdc7c68eab27debe525" FOREIGN KEY ("businessId", "storeId", "locationId") REFERENCES "inventory_location"("businessId","storeId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`CREATE FUNCTION movement_places_add_up() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF EXISTS (
      SELECT 1 FROM "goods_move" move
      WHERE move."businessId" = NEW."businessId" AND move."storeId" = NEW."storeId" AND move."movementId" = NEW."movementId"
        AND (NOT move."isCounted" OR move."units" <> (
          SELECT sum(place."units") FROM "movement_place" place
          WHERE place."businessId" = NEW."businessId" AND place."storeId" = NEW."storeId" AND place."movementId" = NEW."movementId"))
    ) THEN
      RAISE EXCEPTION 'the places of movement % do not add up to its units', NEW."movementId" USING ERRCODE = 'check_violation';
    END IF;
    RETURN NULL;
  END;
  $$`);
    await queryRunner.query(`CREATE CONSTRAINT TRIGGER "movement_places_add_up" AFTER INSERT OR UPDATE ON "movement_place"
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION movement_places_add_up()`);
  }

  private async createGoodsOutPlaces(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "goods_out_place" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "codOrderId" bigint NOT NULL, "variantId" integer NOT NULL, "locationId" bigint NOT NULL, "journalledNet" integer NOT NULL, CONSTRAINT "CHK_goods_out_place_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_1ca2310ffec4338371e0223763f" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_9037f2e14d06d598f20e2c880b" ON "goods_out_place" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "goods_out_place_location" ON "goods_out_place" ("businessId", "storeId", "locationId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "goods_out_place_scope" ON "goods_out_place" ("businessId", "storeId", "codOrderId", "variantId", "locationId")`);
    await queryRunner.query(`ALTER TABLE "goods_out_place" ADD CONSTRAINT "FK_093bc3ba948eaedd8ea4ba4dbc5" FOREIGN KEY ("businessId", "storeId", "codOrderId", "variantId") REFERENCES "goods_out"("businessId","storeId","codOrderId","variantId") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_out_place" ADD CONSTRAINT "FK_0117c4be71e9038991a0c525d80" FOREIGN KEY ("businessId", "storeId", "locationId") REFERENCES "inventory_location"("businessId","storeId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
  }

  private async createParcelOrigins(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "parcel_origin" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "codOrderId" bigint NOT NULL, "parcelId" bigint NOT NULL, "locationId" bigint NOT NULL, CONSTRAINT "CHK_parcel_origin_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_bcb54ce206fa59b75c5eb154f7e" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_6d1a24716bc858c1c31820debd" ON "parcel_origin" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "parcel_origin_location" ON "parcel_origin" ("businessId", "storeId", "locationId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "parcel_origin_parcel" ON "parcel_origin" ("businessId", "storeId", "parcelId")`);
    await queryRunner.query(`ALTER TABLE "parcel_origin" ADD CONSTRAINT "FK_0e5546f454b090dacc7a5120f9b" FOREIGN KEY ("businessId", "storeId", "codOrderId", "parcelId") REFERENCES "parcel"("businessId","storeId","codOrderId","id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "parcel_origin" ADD CONSTRAINT "FK_dfc5bf8823cec608ebdb5fe1596" FOREIGN KEY ("businessId", "storeId", "locationId") REFERENCES "inventory_location"("businessId","storeId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
  }
}
