/** What `synchronize` cannot make: the trigger that gives every new store the location holding its stock. */
export const STORE_FIRST_LOCATION_SQL = [
  `CREATE FUNCTION store_first_location() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    INSERT INTO "inventory_location" ("businessId", "storeId", "id", "name", "kind", "holdsRest", "isDefault", "shipsFromHere", "isOpen")
    VALUES (NEW."businessId", NEW."id", NEW."id", NEW."name", 'warehouse', true, true, true, true);
    RETURN NULL;
  END;
  $$`,
  `CREATE TRIGGER "store_first_location" AFTER INSERT ON "store"
    FOR EACH ROW EXECUTE FUNCTION store_first_location()`,
] as const;
