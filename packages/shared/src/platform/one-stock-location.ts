/** Lets Postgres refuse a second stock location; the migration and the plugin test servers run the same statement. */
export const ONE_STOCK_LOCATION_SQL = 'CREATE UNIQUE INDEX "stock_location_only_one" ON "stock_location" ((true))';
