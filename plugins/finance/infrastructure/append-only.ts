export const appendOnlySql = (table: string): readonly string[] => [
  `CREATE FUNCTION ${table}_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION '${table} is append-only';
  END;
  $$`,
  `CREATE TRIGGER "${table}_append_only" BEFORE UPDATE OR DELETE ON "${table}"
    FOR EACH ROW EXECUTE FUNCTION ${table}_append_only()`,
];
