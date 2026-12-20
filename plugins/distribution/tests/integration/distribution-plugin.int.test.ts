import { OutboxConsumerRegistry } from '@cod/plugin-platform-outbox';
import { PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { DistributionPlugin } from '../../distribution.plugin';
import { ASSIGN_CONSUMER_NAME } from '../../infrastructure/order-placed.consumer';
import { distributionTestEnvironment } from './distribution-kit';

const BOOT_TIMEOUT_MS = 240_000;
const { server } = distributionTestEnvironment(960);

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

it('boots with the plugin registered in the full chain, its order.placed consumer registered', () => {
  // Assert
  expect(server.app.get(DistributionPlugin)).toBeInstanceOf(DistributionPlugin);
  expect(
    server.app
      .get(OutboxConsumerRegistry)
      .forTopic('order.placed')
      .map(({ name }) => name),
  ).toContain(ASSIGN_CONSUMER_NAME);
});
