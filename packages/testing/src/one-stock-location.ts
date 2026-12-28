import { ONE_STOCK_LOCATION_SQL } from '@cod/shared';
import { TransactionalConnection } from '@vendure/core';
import type { TestServer } from '@vendure/testing';

export function withOneStockLocation(server: TestServer): void {
  const init = server.init.bind(server);
  server.init = async (options) => {
    await init(options);
    await server.app.get(TransactionalConnection).rawConnection.query(ONE_STOCK_LOCATION_SQL);
  };
}
