import { ONE_STOCK_LOCATION_SQL } from '@cod/shared';
import type { TestServer } from '@vendure/testing';
import { expect, it } from 'vitest';
import { PLUGIN_TEST_INITIAL_DATA } from '../src/create-plugin-test-environment';
import { withOneStockLocation } from '../src/one-stock-location';

it('makes the database refuse a second stock location once the schema exists', async () => {
  const steps: string[] = [];
  const record = (step: string): Promise<void> => {
    steps.push(step);
    return Promise.resolve();
  };
  const server = {
    init: () => record('schema'),
    app: { get: () => ({ rawConnection: { query: record } }) },
  } as unknown as TestServer;
  withOneStockLocation(server);

  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA });

  expect(steps).toEqual(['schema', ONE_STOCK_LOCATION_SQL]);
});
