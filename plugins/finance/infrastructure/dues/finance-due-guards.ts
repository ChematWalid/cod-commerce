/** What `synchronize` cannot make for the entries of a refund or a compensation: they are append-only. */
export const FINANCE_DUE_GUARDS_SQL = [
  `CREATE FUNCTION finance_due_entry_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'finance_due_entry is append-only';
  END;
  $$`,
  `CREATE TRIGGER "finance_due_entry_append_only" BEFORE UPDATE OR DELETE ON "finance_due_entry"
    FOR EACH ROW EXECUTE FUNCTION finance_due_entry_append_only()`,
] as const;
