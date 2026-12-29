/** What `synchronize` cannot make: the rule that the places of a movement add up to its units when a transaction commits. */
export const MOVEMENT_PLACES_ADD_UP_SQL = [
  `CREATE FUNCTION movement_places_add_up() RETURNS trigger LANGUAGE plpgsql AS $$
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
  $$`,
  `CREATE CONSTRAINT TRIGGER "movement_places_add_up" AFTER INSERT OR UPDATE ON "movement_place"
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION movement_places_add_up()`,
] as const;
