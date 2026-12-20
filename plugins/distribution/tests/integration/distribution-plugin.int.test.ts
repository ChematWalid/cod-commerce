import { createPluginTestEnvironment, loadPluginTestDbConfig, PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { DistributionPlugin } from '../../distribution.plugin';

const { server } = createPluginTestEnvironment({
  plugins: [DistributionPlugin],
  db: loadPluginTestDbConfig(process.env),
});

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
});

afterAll(async () => {
  await server.destroy();
});

it('boots with the plugin registered', () => {
  // Assert
  expect(server.app.get(DistributionPlugin)).toBeInstanceOf(DistributionPlugin);
});
