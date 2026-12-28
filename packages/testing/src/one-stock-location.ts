import { TransactionalConnection } from '@vendure/core';
import type { TestServer } from '@vendure/testing';

export const ONE_STOCK_LOCATION_SQL = 'CREATE UNIQUE INDEX "stock_location_only_one" ON "stock_location" ((true))';

export function withOneStockLocation(server: TestServer): void {
  const init = server.init.bind(server);
  server.init = async (options) => {
    await init(options);
    await server.app.get(TransactionalConnection).rawConnection.query(ONE_STOCK_LOCATION_SQL);
  };
}
