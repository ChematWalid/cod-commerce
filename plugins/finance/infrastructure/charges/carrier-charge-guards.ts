/** What `synchronize` cannot make for the charges of a carrier: the covering index of their sum, and append-only. */
export const CARRIER_CHARGE_GUARDS_SQL = [
  `CREATE INDEX "carrier_charge_entry_open" ON "carrier_charge_entry" ("businessId", "carrierAccountId") INCLUDE ("amount")`,
  `CREATE FUNCTION carrier_charge_entry_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'carrier_charge_entry is append-only';
  END;
  $$`,
  `CREATE TRIGGER "carrier_charge_entry_append_only" BEFORE UPDATE OR DELETE ON "carrier_charge_entry"
    FOR EACH ROW EXECUTE FUNCTION carrier_charge_entry_append_only()`,
] as const;
